package api

import (
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"testing/fstest"
	"time"

	"gpu-manager/internal/inventory"
	"gpu-manager/internal/server/remote"
	"gpu-manager/internal/server/store"
)

// fakeCollector returns whatever the test sets, and counts calls.
type fakeCollector struct {
	err   error
	calls int
}

func (f *fakeCollector) Inventory(ctx context.Context, target, command string) (inventory.Report, []byte, error) {
	f.calls++
	if f.err != nil {
		return inventory.Report{}, nil, f.err
	}
	r := inventory.Report{Schema: 1, Source: "nvml", DriverVersion: "550.54.15",
		Host: inventory.Host{Hostname: "real-" + target}, GPUs: []inventory.GPU{{Index: 0}, {Index: 1}}, Warnings: []string{"w"}}
	raw, _ := json.Marshal(r)
	return r, raw, nil
}

func newTestServer(t *testing.T) (*httptest.Server, *fakeCollector) {
	t.Helper()
	st, err := store.Open(filepath.Join(t.TempDir(), "test.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { st.Close() })
	fc := &fakeCollector{}
	s := &Server{Store: st, Collector: fc, Log: slog.New(slog.NewTextHandler(io.Discard, nil)), CollectTimeout: 5 * time.Second, SlowAfter: 5 * time.Second}
	ui := fstest.MapFS{"index.html": {Data: []byte("<html>app</html>")}, "assets/a.js": {Data: []byte("js")}}
	ts := httptest.NewServer(s.Handler(ui))
	t.Cleanup(ts.Close)
	return ts, fc
}

// do sends a request the way the web UI does and decodes the JSON reply into out.
func do(t *testing.T, ts *httptest.Server, method, path, body string, out any) int {
	t.Helper()
	req, _ := http.NewRequest(method, ts.URL+path, strings.NewReader(body))
	if body != "" || method != http.MethodGet {
		req.Header.Set("Content-Type", "application/json")
	}
	res, err := ts.Client().Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	raw, _ := io.ReadAll(res.Body)
	if out != nil && len(raw) > 0 {
		if err := json.Unmarshal(raw, out); err != nil {
			t.Fatalf("%s %s: JSON 아님: %s", method, path, raw)
		}
	}
	return res.StatusCode
}

func TestNodeLifecycle(t *testing.T) {
	ts, fc := newTestServer(t)

	var list struct{ Items []nodeView }
	if code := do(t, ts, "GET", "/api/v1/nodes", "", &list); code != 200 || len(list.Items) != 0 {
		t.Fatalf("빈 목록을 기대: %d %+v", code, list)
	}

	var created nodeView
	code := do(t, ts, "POST", "/api/v1/nodes", `{"name":"gpu-node-01","target":"ops@10.0.0.5","site":"판교"}`, &created)
	if code != 201 {
		t.Fatalf("등록: %d %+v", code, created)
	}
	if created.State != "connected" || created.Command != "gpu-manager" || created.Method != "ssh" || created.GPUCount != 2 ||
		created.Hostname != "real-ops@10.0.0.5" || created.LastSeen == "" || created.Warnings != 1 {
		t.Errorf("등록 직후 수집 결과가 담겨야 한다: %+v", created)
	}
	if fc.calls != 1 {
		t.Errorf("등록 시 한 번 수집: %d", fc.calls)
	}

	var e struct{ Error string }
	if code := do(t, ts, "POST", "/api/v1/nodes", `{"name":"gpu-node-01","target":"local"}`, &e); code != 409 || e.Error == "" {
		t.Errorf("중복 등록은 409: %d %+v", code, e)
	}

	// 수집이 실패로 바뀌어도 마지막으로 성공한 결과와 시각은 남는다.
	fc.err = &remote.Error{Stage: remote.StageAuth, Reason: "SSH 인증이 거부되었습니다", Hint: "키를 확인하세요."}
	var after nodeView
	if code := do(t, ts, "POST", "/api/v1/nodes/gpu-node-01/collect", "", &after); code != 200 {
		t.Fatalf("수집: %d", code)
	}
	if after.State != "auth-failed" || after.LastSeen != created.LastSeen || after.GPUCount != 2 || after.Error != "SSH 인증이 거부되었습니다" || after.PathNote != "키를 확인하세요." {
		t.Errorf("실패 후: %+v", after)
	}
	var states []string
	for _, p := range after.Path {
		states = append(states, p.State)
	}
	if strings.Join(states, ",") != "ok,ok,bad,skip,skip" {
		t.Errorf("경로 단계: %v", states)
	}

	var inv struct {
		Node   nodeView
		Report *inventory.Report
	}
	if code := do(t, ts, "GET", "/api/v1/nodes/gpu-node-01/inventory", "", &inv); code != 200 || inv.Report == nil || len(inv.Report.GPUs) != 2 {
		t.Errorf("인벤토리: %d %+v", code, inv)
	}

	var all struct {
		Items []struct {
			Node   nodeView
			Report *inventory.Report
		}
	}
	if code := do(t, ts, "GET", "/api/v1/inventory", "", &all); code != 200 || len(all.Items) != 1 || all.Items[0].Node.Name != "gpu-node-01" || all.Items[0].Report == nil {
		t.Errorf("전체 인벤토리: %d %+v", code, all)
	}

	if code := do(t, ts, "DELETE", "/api/v1/nodes/gpu-node-01", "", nil); code != 204 {
		t.Errorf("삭제: %d", code)
	}
	if code := do(t, ts, "GET", "/api/v1/nodes/gpu-node-01/inventory", "", &e); code != 404 {
		t.Errorf("삭제 후 404: %d", code)
	}
	if code := do(t, ts, "DELETE", "/api/v1/nodes/gpu-node-01", "", &e); code != 404 {
		t.Errorf("없는 노드 삭제는 404: %d", code)
	}
}

func TestFailureStates(t *testing.T) {
	for stage, want := range map[string]string{remote.StageConnect: "disconnected", remote.StageAuth: "auth-failed", remote.StageRun: "error", remote.StageParse: "error"} {
		ts, fc := newTestServer(t)
		fc.err = &remote.Error{Stage: stage, Reason: "실패"}
		var v nodeView
		do(t, ts, "POST", "/api/v1/nodes", `{"name":"n1","target":"n1"}`, &v)
		if v.State != want || v.LastSeen != "" || v.GPUCount != 0 {
			t.Errorf("%s 단계 실패 → %s 기대: %+v", stage, want, v)
		}
		var inv struct{ Report *inventory.Report }
		do(t, ts, "GET", "/api/v1/nodes/n1/inventory", "", &inv)
		if inv.Report != nil {
			t.Errorf("성공한 적이 없으면 report 는 null")
		}
	}
}

func TestCreateNodeValidation(t *testing.T) {
	ts, fc := newTestServer(t)
	for _, body := range []string{
		`not json`,
		`{"name":"","target":"local"}`,
		`{"name":"has space","target":"local"}`,
		`{"name":"n1","target":"-oProxyCommand=x"}`,
		`{"name":"n1","target":"host;id"}`,
		`{"name":"n1","target":"local","command":"gpu-manager; id"}`,
		`{"name":"n1","target":"local","unknown":1}`,
	} {
		var e struct{ Error string }
		if code := do(t, ts, "POST", "/api/v1/nodes", body, &e); code != 400 || e.Error == "" {
			t.Errorf("%s → 400 기대: %d %q", body, code, e.Error)
		}
	}
	if fc.calls != 0 {
		t.Errorf("거부된 요청은 수집을 실행하지 않는다: %d", fc.calls)
	}
}

// 다른 웹 페이지가 브라우저를 통해 보낼 수 있는 요청은 거부되어야 한다.
func TestGuard(t *testing.T) {
	ts, fc := newTestServer(t)
	send := func(method, path string, hdr map[string]string, host string) int {
		req, _ := http.NewRequest(method, ts.URL+path, strings.NewReader(`{"name":"n1","target":"local"}`))
		for k, v := range hdr {
			req.Header.Set(k, v)
		}
		if host != "" {
			req.Host = host
		}
		res, err := ts.Client().Do(req)
		if err != nil {
			t.Fatal(err)
		}
		res.Body.Close()
		return res.StatusCode
	}
	json := "application/json"
	if c := send("POST", "/api/v1/nodes", map[string]string{"Content-Type": "text/plain"}, ""); c != 415 {
		t.Errorf("form 으로 보낼 수 있는 형식은 415: %d", c)
	}
	if c := send("POST", "/api/v1/nodes", map[string]string{"Content-Type": json, "Origin": "https://evil.example"}, ""); c != 403 {
		t.Errorf("다른 Origin 은 403: %d", c)
	}
	if c := send("POST", "/api/v1/nodes", map[string]string{"Content-Type": json, "Sec-Fetch-Site": "cross-site"}, ""); c != 403 {
		t.Errorf("cross-site 는 403: %d", c)
	}
	if c := send("GET", "/api/v1/nodes", nil, "evil.example:8080"); c != 403 {
		t.Errorf("loopback 이 아닌 Host 는 403 (DNS rebinding): %d", c)
	}
	if fc.calls != 0 {
		t.Fatalf("거부된 요청이 수집을 실행했다: %d", fc.calls)
	}
	if c := send("POST", "/api/v1/nodes", map[string]string{"Content-Type": json, "Origin": "http://localhost:5173"}, ""); c != 201 {
		t.Errorf("개발 서버(localhost) Origin 은 허용: %d", c)
	}
}

func TestUIFallback(t *testing.T) {
	ts, _ := newTestServer(t)
	get := func(path string) (int, string) {
		res, err := ts.Client().Get(ts.URL + path)
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		b, _ := io.ReadAll(res.Body)
		return res.StatusCode, string(b)
	}
	if c, b := get("/assets/a.js"); c != 200 || b != "js" {
		t.Errorf("파일: %d %q", c, b)
	}
	for _, p := range []string{"/", "/nodes/gpu-node-01", "/assets"} {
		if c, b := get(p); c != 200 || !strings.Contains(b, "app") {
			t.Errorf("%s 는 index.html: %d %q", p, c, b)
		}
	}
	if c, b := get("/api/v1/nope"); c != 404 || !strings.Contains(b, "error") {
		t.Errorf("없는 API 는 JSON 404: %d %q", c, b)
	}
}
