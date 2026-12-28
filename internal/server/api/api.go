// Package api is gpu-server's HTTP API and the collection loop behind it.
package api

import (
	"context"
	"encoding/json"
	"errors"
	"io/fs"
	"log/slog"
	"net"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"sync"
	"time"

	"gpu-manager/internal/inventory"
	"gpu-manager/internal/server/remote"
	"gpu-manager/internal/server/store"
)

// Collector 는 노드에서 인벤토리를 가져온다. 테스트에서 바꿔 끼운다.
type Collector interface {
	Inventory(ctx context.Context, target, command string) (inventory.Report, []byte, error)
}

type Server struct {
	Store     *store.Store
	Collector Collector
	Log       *slog.Logger
	// CollectTimeout 은 노드 하나를 수집하는 제한 시간.
	CollectTimeout time.Duration
	// SlowAfter 보다 오래 걸린 수집은 "지연"으로 표시한다.
	SlowAfter time.Duration
	Version   string

	locks sync.Map // 노드 이름 → *sync.Mutex. 같은 노드를 동시에 수집하지 않는다.
}

var nodeNameRe = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9._-]{0,62}$`)

// Handler returns the API under /api/v1 and, when ui is not nil, the web UI everywhere else.
func (s *Server) Handler(ui fs.FS) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/v1/meta", s.handleMeta)
	mux.HandleFunc("GET /api/v1/nodes", s.handleListNodes)
	mux.HandleFunc("POST /api/v1/nodes", s.handleCreateNode)
	mux.HandleFunc("DELETE /api/v1/nodes/{name}", s.handleDeleteNode)
	mux.HandleFunc("POST /api/v1/nodes/{name}/collect", s.handleCollectNode)
	mux.HandleFunc("GET /api/v1/nodes/{name}/inventory", s.handleInventory)
	mux.HandleFunc("GET /api/v1/inventory", s.handleAllInventory)
	mux.HandleFunc("/api/", func(w http.ResponseWriter, r *http.Request) {
		writeError(w, http.StatusNotFound, "없는 API 경로입니다.")
	})
	mux.Handle("/", uiHandler(ui))
	return guard(mux)
}

// guard rejects requests a browser could be tricked into sending.
//
// 아직 로그인이 없고 서버는 이 장비(loopback)에서만 듣는다. 그래도 사용자가 연 다른 웹 페이지가
// 브라우저를 통해 localhost 로 요청을 보낼 수 있고, 노드 등록은 곧 SSH 명령 실행이므로 막아야 한다.
//   - Host 가 loopback 이 아니면 거부한다 (DNS rebinding).
//   - Origin 이 있는데 loopback 이 아니면 거부한다 (다른 사이트에서 온 요청).
//   - 값을 바꾸는 요청은 JSON 이어야 한다 (HTML form 으로는 보낼 수 없는 형식).
func guard(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !loopbackHost(r.Host) {
			writeError(w, http.StatusForbidden, "이 서버는 localhost 주소로만 접속할 수 있습니다.")
			return
		}
		if origin := r.Header.Get("Origin"); origin != "" {
			u, err := url.Parse(origin)
			if err != nil || !loopbackHost(u.Host) {
				writeError(w, http.StatusForbidden, "다른 사이트에서 온 요청은 받지 않습니다.")
				return
			}
		}
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			if site := r.Header.Get("Sec-Fetch-Site"); site == "cross-site" {
				writeError(w, http.StatusForbidden, "다른 사이트에서 온 요청은 받지 않습니다.")
				return
			}
			ct, _, _ := strings.Cut(r.Header.Get("Content-Type"), ";")
			if strings.TrimSpace(ct) != "application/json" {
				writeError(w, http.StatusUnsupportedMediaType, "Content-Type 은 application/json 이어야 합니다.")
				return
			}
		}
		next.ServeHTTP(w, r)
	})
}

func loopbackHost(hostport string) bool {
	host := hostport
	if h, _, err := net.SplitHostPort(hostport); err == nil {
		host = h
	}
	host = strings.Trim(host, "[]")
	if host == "localhost" {
		return true
	}
	ip := net.ParseIP(host)
	return ip != nil && ip.IsLoopback()
}

// uiHandler serves the single-page app: real files as they are, every other path as index.html.
func uiHandler(ui fs.FS) http.Handler {
	if ui == nil {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "text/plain; charset=utf-8")
			w.WriteHeader(http.StatusNotFound)
			w.Write([]byte("이 gpu-server 에는 화면이 들어 있지 않습니다.\n" +
				"web/ 에서 `npm run build:server` 를 실행한 뒤 `go build -tags embedweb ./cmd/gpu-server` 로 빌드하거나,\n" +
				"-web-dir 로 web/dist 디렉터리를 지정하세요. API 는 /api/v1 에서 동작합니다.\n"))
		})
	}
	files := http.FileServerFS(ui)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		name := strings.TrimPrefix(r.URL.Path, "/")
		if name == "" {
			name = "index.html"
		}
		if info, err := fs.Stat(ui, name); err != nil || info.IsDir() {
			// 화면 쪽 라우팅이 처리할 경로다. 캐시하면 새 버전의 파일 이름을 못 찾는다.
			w.Header().Set("Cache-Control", "no-cache")
			http.ServeFileFS(w, r, ui, "index.html")
			return
		}
		if name == "index.html" {
			w.Header().Set("Cache-Control", "no-cache")
		}
		files.ServeHTTP(w, r)
	})
}

// ---- 응답 형식 ----

type pathStep struct {
	State  string `json:"state"` // ok | bad | skip
	Label  string `json:"label"`
	Detail string `json:"detail"`
}

type nodeView struct {
	Name    string  `json:"name"`
	Site    string  `json:"site"`
	Method  string  `json:"method"` // local | ssh
	Via     *string `json:"via"`
	Profile string  `json:"profile"`
	Target  string  `json:"target"`
	Command string  `json:"command"`
	// State: pending(수집 전) | connected | slow | auth-failed | disconnected | error(접속은 되나 실행·해석 실패)
	State string `json:"state"`
	// LastSeen 은 마지막으로 수집에 성공한 시각(RFC 3339). 없으면 빈 문자열.
	LastSeen   string     `json:"lastSeen"`
	CheckedAt  string     `json:"checkedAt"`
	DurationMS int64      `json:"durationMs"`
	Path       []pathStep `json:"path"`
	PathNote   string     `json:"pathNote,omitempty"`
	Error      string     `json:"error,omitempty"`
	// 아래는 마지막으로 성공한 수집에서 온 값.
	Source        string `json:"source,omitempty"`
	Hostname      string `json:"hostname,omitempty"`
	DriverVersion string `json:"driverVersion,omitempty"`
	GPUCount      int    `json:"gpuCount"`
	Warnings      int    `json:"warnings"`
}

type inventoryView struct {
	Node nodeView `json:"node"`
	// Report 는 마지막으로 성공한 수집 결과. 한 번도 성공하지 못했으면 null.
	Report json.RawMessage `json:"report"`
}

func (s *Server) view(n store.Node, snap store.Snapshot, found bool) nodeView {
	v := nodeView{Name: n.Name, Site: n.Site, Method: "ssh", Profile: n.Target, Target: n.Target, Command: n.Command, State: "pending"}
	if n.Target == remote.LocalTarget {
		v.Method = "local"
	}
	if !found {
		v.Path = steps(v.Method, "", "", 0)
		return v
	}
	v.CheckedAt = snap.AttemptedAt.UTC().Format(time.RFC3339)
	v.DurationMS = snap.DurationMS
	if !snap.LastOKAt.IsZero() {
		v.LastSeen = snap.LastOKAt.UTC().Format(time.RFC3339)
	}
	if len(snap.Report) > 0 {
		var r inventory.Report
		if json.Unmarshal(snap.Report, &r) == nil {
			v.Source, v.Hostname, v.DriverVersion = r.Source, r.Host.Hostname, r.DriverVersion
			v.GPUCount, v.Warnings = len(r.GPUs), len(r.Warnings)
		}
	}
	switch {
	case snap.OK && time.Duration(snap.DurationMS)*time.Millisecond > s.SlowAfter:
		v.State = "slow"
	case snap.OK:
		v.State = "connected"
	case snap.Stage == remote.StageAuth:
		v.State = "auth-failed"
	case snap.Stage == remote.StageConnect:
		v.State = "disconnected"
	default:
		v.State = "error"
	}
	reason, hint, _ := strings.Cut(snap.Error, "\n")
	if !snap.OK {
		v.Error, v.PathNote = reason, hint
	}
	v.Path = steps(v.Method, snap.Stage, reason, snap.DurationMS)
	return v
}

// steps lays out the collection as the stages an operator recognises, marking where it stopped.
// failed 가 "" 이고 detail 도 "" 이면 아직 시도 전이다.
func steps(method, failed, reason string, durationMS int64) []pathStep {
	type stage struct{ id, label, ok string }
	order := []stage{
		{remote.StageConnect, "노드 연결", "SSH 연결됨"},
		{remote.StageAuth, "SSH 인증", "인증됨"},
		{remote.StageRun, "gpu-manager 실행", "json inventory 실행됨"},
		{remote.StageParse, "결과 해석", "JSON 형식 확인됨"},
	}
	if method == "local" {
		order = order[2:]
	}
	out := []pathStep{{State: "ok", Label: "관리 서버", Detail: "gpu-server · 이 장비"}}
	pending := failed == "" && reason == "" && durationMS == 0
	stopped := false
	for _, st := range order {
		switch {
		case pending:
			out = append(out, pathStep{State: "skip", Label: st.label, Detail: "아직 수집하지 않음"})
		case stopped:
			out = append(out, pathStep{State: "skip", Label: st.label, Detail: "이전 단계 실패로 건너뜀"})
		case st.id == failed:
			out = append(out, pathStep{State: "bad", Label: st.label, Detail: reason})
			stopped = true
		default:
			out = append(out, pathStep{State: "ok", Label: st.label, Detail: st.ok})
		}
	}
	return out
}

// ---- 핸들러 ----

func (s *Server) handleMeta(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{"name": "gpu-server", "version": s.Version, "schema": inventory.SchemaVersion})
}

func (s *Server) handleListNodes(w http.ResponseWriter, r *http.Request) {
	nodes, err := s.Store.Nodes(r.Context())
	if err != nil {
		s.fail(w, r, err)
		return
	}
	items := make([]nodeView, 0, len(nodes))
	for _, n := range nodes {
		snap, found, err := s.Store.Snapshot(r.Context(), n.Name)
		if err != nil {
			s.fail(w, r, err)
			return
		}
		items = append(items, s.view(n, snap, found))
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": items})
}

type createNodeRequest struct {
	Name    string `json:"name"`
	Target  string `json:"target"`
	Command string `json:"command"`
	Site    string `json:"site"`
}

func (s *Server) handleCreateNode(w http.ResponseWriter, r *http.Request) {
	var req createNodeRequest
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, 64<<10))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "요청 본문을 JSON 으로 읽지 못했습니다.")
		return
	}
	req.Name, req.Target = strings.TrimSpace(req.Name), strings.TrimSpace(req.Target)
	req.Command, req.Site = strings.TrimSpace(req.Command), strings.TrimSpace(req.Site)
	if req.Command == "" {
		req.Command = "gpu-manager"
	}
	switch {
	case !nodeNameRe.MatchString(req.Name):
		writeError(w, http.StatusBadRequest, "노드 이름은 영문·숫자로 시작하고 영문, 숫자, . _ - 만 쓸 수 있습니다 (63자 이하).")
		return
	case remote.ValidateTarget(req.Target) != "":
		writeError(w, http.StatusBadRequest, remote.ValidateTarget(req.Target))
		return
	case remote.ValidateCommand(req.Command) != "":
		writeError(w, http.StatusBadRequest, remote.ValidateCommand(req.Command))
		return
	case len([]rune(req.Site)) > 64:
		writeError(w, http.StatusBadRequest, "위치는 64자 이하여야 합니다.")
		return
	}
	n := store.Node{Name: req.Name, Target: req.Target, Command: req.Command, Site: req.Site, CreatedAt: time.Now()}
	if err := s.Store.CreateNode(r.Context(), n); err != nil {
		if errors.Is(err, store.ErrExists) {
			writeError(w, http.StatusConflict, req.Name+"은(는) 이미 등록된 노드입니다.")
			return
		}
		s.fail(w, r, err)
		return
	}
	s.Log.Info("노드 등록", "node", n.Name, "target", n.Target)
	// 등록 직후 한 번 수집해 결과를 함께 돌려준다. 수집이 실패해도 등록은 유지된다.
	snap := s.Collect(r.Context(), n)
	writeJSON(w, http.StatusCreated, s.view(n, snap, true))
}

func (s *Server) handleDeleteNode(w http.ResponseWriter, r *http.Request) {
	name := r.PathValue("name")
	if err := s.Store.DeleteNode(r.Context(), name); err != nil {
		s.failNode(w, r, err)
		return
	}
	s.Log.Info("노드 삭제", "node", name)
	w.WriteHeader(http.StatusNoContent)
}

func (s *Server) handleCollectNode(w http.ResponseWriter, r *http.Request) {
	n, err := s.Store.Node(r.Context(), r.PathValue("name"))
	if err != nil {
		s.failNode(w, r, err)
		return
	}
	snap := s.Collect(r.Context(), n)
	writeJSON(w, http.StatusOK, s.view(n, snap, true))
}

func (s *Server) handleInventory(w http.ResponseWriter, r *http.Request) {
	n, err := s.Store.Node(r.Context(), r.PathValue("name"))
	if err != nil {
		s.failNode(w, r, err)
		return
	}
	snap, found, err := s.Store.Snapshot(r.Context(), n.Name)
	if err != nil {
		s.fail(w, r, err)
		return
	}
	out := inventoryView{Node: s.view(n, snap, found), Report: json.RawMessage("null")}
	if len(snap.Report) > 0 {
		out.Report = snap.Report
	}
	writeJSON(w, http.StatusOK, out)
}

// handleAllInventory returns every node with its last successful report, for screens that span nodes.
func (s *Server) handleAllInventory(w http.ResponseWriter, r *http.Request) {
	nodes, err := s.Store.Nodes(r.Context())
	if err != nil {
		s.fail(w, r, err)
		return
	}
	items := make([]inventoryView, 0, len(nodes))
	for _, n := range nodes {
		snap, found, err := s.Store.Snapshot(r.Context(), n.Name)
		if err != nil {
			s.fail(w, r, err)
			return
		}
		item := inventoryView{Node: s.view(n, snap, found), Report: json.RawMessage("null")}
		if len(snap.Report) > 0 {
			item.Report = snap.Report
		}
		items = append(items, item)
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": items})
}

// ---- 수집 ----

// Collect runs one collection for a node, stores the outcome and returns the stored snapshot.
// 같은 노드에 대한 요청이 겹치면 앞의 것이 끝날 때까지 기다린다.
func (s *Server) Collect(ctx context.Context, n store.Node) store.Snapshot {
	lock, _ := s.locks.LoadOrStore(n.Name, &sync.Mutex{})
	lock.(*sync.Mutex).Lock()
	defer lock.(*sync.Mutex).Unlock()

	// 요청을 보낸 브라우저가 떠나도 수집과 저장은 끝까지 한다.
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), s.CollectTimeout)
	defer cancel()

	start := time.Now()
	_, raw, err := s.Collector.Inventory(ctx, n.Target, n.Command)
	snap := store.Snapshot{Node: n.Name, AttemptedAt: start, DurationMS: time.Since(start).Milliseconds(), OK: err == nil, Report: raw}
	if err != nil {
		var rerr *remote.Error
		if errors.As(err, &rerr) {
			snap.Stage, snap.Error = rerr.Stage, rerr.Reason
			// 사유와 다음에 해볼 일을 줄로 나눠 저장한다. view 가 다시 나눈다.
			if rerr.Hint != "" {
				snap.Error += "\n" + rerr.Hint
			}
		} else {
			snap.Stage, snap.Error = remote.StageRun, err.Error()
		}
		s.Log.Warn("수집 실패", "node", n.Name, "stage", snap.Stage, "error", snap.Error)
	}
	if err := s.Store.SaveSnapshot(ctx, snap); err != nil {
		// 등록이 그사이 삭제된 경우도 여기로 온다.
		s.Log.Warn("수집 결과 저장 실패", "node", n.Name, "error", err)
	}
	stored, found, err := s.Store.Snapshot(ctx, n.Name)
	if err != nil || !found {
		return snap
	}
	return stored
}

// Run collects every node every interval until ctx is done. 한 번에 네 노드까지 동시에 수집한다.
func (s *Server) Run(ctx context.Context, interval time.Duration) {
	ticker := time.NewTicker(interval)
	defer ticker.Stop()
	for {
		nodes, err := s.Store.Nodes(ctx)
		if err != nil && ctx.Err() == nil {
			s.Log.Error("노드 목록 조회 실패", "error", err)
		}
		sem := make(chan struct{}, 4)
		var wg sync.WaitGroup
		for _, n := range nodes {
			wg.Add(1)
			sem <- struct{}{}
			go func() {
				defer wg.Done()
				defer func() { <-sem }()
				s.Collect(ctx, n)
			}()
		}
		wg.Wait()
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}

// ---- 공통 ----

func (s *Server) failNode(w http.ResponseWriter, r *http.Request, err error) {
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, r.PathValue("name")+"은(는) 등록되지 않은 노드입니다.")
		return
	}
	s.fail(w, r, err)
}

func (s *Server) fail(w http.ResponseWriter, r *http.Request, err error) {
	s.Log.Error("요청 처리 실패", "method", r.Method, "path", r.URL.Path, "error", err)
	writeError(w, http.StatusInternalServerError, "서버에서 요청을 처리하지 못했습니다. 서버 로그를 확인하세요.")
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	enc := json.NewEncoder(w)
	enc.SetEscapeHTML(false)
	enc.Encode(v)
}

func writeError(w http.ResponseWriter, status int, msg string) {
	writeJSON(w, status, map[string]string{"error": msg})
}
