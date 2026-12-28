package remote

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestValidate(t *testing.T) {
	for _, ok := range []string{"local", "gpu-node-01", "root@10.0.0.5", "ops@gpu01.dc.example"} {
		if msg := ValidateTarget(ok); msg != "" {
			t.Errorf("대상 %q 는 허용되어야 한다: %s", ok, msg)
		}
	}
	// ssh 옵션이나 셸 문법으로 읽힐 수 있는 값.
	for _, bad := range []string{"", "-oProxyCommand=x", "a b", "host;id", "a@b@c", "host$(id)", "@host"} {
		if ValidateTarget(bad) == "" {
			t.Errorf("대상 %q 는 거부되어야 한다", bad)
		}
	}
	for _, ok := range []string{"gpu-manager", "sudo -n /usr/local/bin/gpu-manager", "env GPU_MANAGER_MOCK=dgxa100 ./gpu-manager"} {
		if msg := ValidateCommand(ok); msg != "" {
			t.Errorf("명령 %q 는 허용되어야 한다: %s", ok, msg)
		}
	}
	for _, bad := range []string{"", "-x", "gpu-manager; rm -rf /", "a && b", "a | b", "$(id)", "a  b", "a`id`", "a > /tmp/x", "a\nb"} {
		if ValidateCommand(bad) == "" {
			t.Errorf("명령 %q 는 거부되어야 한다", bad)
		}
	}
}

// fakeSSH writes a script that stands in for ssh: it records its arguments and runs body.
func fakeSSH(t *testing.T, body string) (bin, argsFile string) {
	t.Helper()
	dir := t.TempDir()
	bin, argsFile = filepath.Join(dir, "ssh"), filepath.Join(dir, "args")
	script := "#!/bin/sh\nprintf '%s\\n' \"$@\" > " + argsFile + "\n" + body + "\n"
	if err := os.WriteFile(bin, []byte(script), 0o755); err != nil {
		t.Fatal(err)
	}
	return bin, argsFile
}

const okReport = `{"schema":1,"collectedAt":"2026-12-23T00:00:00Z","source":"nvml","host":{"hostname":"n1","arch":"amd64"},"gpus":[{"index":0,"name":"A100"}],"pciDevices":[],"migProfiles":[],"migInstances":[],"mdevs":[],"warnings":[]}`

func TestInventoryOverSSH(t *testing.T) {
	bin, argsFile := fakeSSH(t, "echo '"+okReport+"'")
	report, raw, err := Runner{SSH: bin}.Inventory(context.Background(), "ops@gpu-node-01", "sudo -n gpu-manager")
	if err != nil {
		t.Fatal(err)
	}
	if report.Host.Hostname != "n1" || len(report.GPUs) != 1 || string(raw) != okReport {
		t.Errorf("report=%+v raw=%s", report, raw)
	}
	args, _ := os.ReadFile(argsFile)
	want := "-o\nBatchMode=yes\n-o\nConnectTimeout=8\n-T\nops@gpu-node-01\nsudo -n gpu-manager json inventory\n"
	if string(args) != want {
		t.Errorf("ssh 인자:\n%s\n기대:\n%s", args, want)
	}
}

func TestInventoryFailures(t *testing.T) {
	cases := []struct {
		name, body, stage, contains string
	}{
		{"인증 거부", "echo 'ops@n1: Permission denied (publickey).' >&2; exit 255", StageAuth, "인증이 거부"},
		{"호스트 키", "echo 'Host key verification failed.' >&2; exit 255", StageAuth, "호스트 키"},
		{"이름 없음", "echo 'ssh: Could not resolve hostname n1: nodename nor servname provided' >&2; exit 255", StageConnect, "이름을 찾지 못했습니다"},
		{"시간 초과", "echo 'ssh: connect to host n1 port 22: Operation timed out' >&2; exit 255", StageConnect, "연결하지 못했습니다"},
		{"명령 없음", "echo 'bash: gpu-manager: command not found' >&2; exit 127", StageRun, "gpu-manager 가 없습니다"},
		{"sudo 비밀번호", "echo 'sudo: a password is required' >&2; exit 1", StageRun, "비밀번호"},
		{"구버전", "echo '사용법: gpu-manager' >&2; exit 2", StageRun, "지원하지 않습니다"},
		{"기타 실패", "echo 'boom' >&2; exit 3", StageRun, "종료 코드 3"},
		{"JSON 아님", "echo 'Welcome to node'", StageParse, "JSON 으로 읽지 못했습니다"},
		{"다른 형식", `echo '{"schema":99}'`, StageParse, "형식(99)"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			bin, _ := fakeSSH(t, c.body)
			_, raw, err := Runner{SSH: bin}.Inventory(context.Background(), "n1", "gpu-manager")
			var rerr *Error
			if !errors.As(err, &rerr) {
				t.Fatalf("remote.Error 를 기대: %v", err)
			}
			if rerr.Stage != c.stage || !strings.Contains(rerr.Reason, c.contains) || raw != nil {
				t.Errorf("stage=%s reason=%q raw=%q", rerr.Stage, rerr.Reason, raw)
			}
		})
	}
}

// 검증에 걸리는 값은 ssh 를 실행하지 않고 거부한다.
func TestInventoryRejectsUnsafeInput(t *testing.T) {
	bin, argsFile := fakeSSH(t, "echo '"+okReport+"'")
	for _, in := range [][2]string{{"-oProxyCommand=touch /tmp/x", "gpu-manager"}, {"n1", "gpu-manager; id"}} {
		if _, _, err := (Runner{SSH: bin}).Inventory(context.Background(), in[0], in[1]); err == nil {
			t.Errorf("%q / %q 는 거부되어야 한다", in[0], in[1])
		}
	}
	if _, err := os.Stat(argsFile); err == nil {
		t.Error("ssh 가 실행되었다")
	}
}

func TestInventoryLocal(t *testing.T) {
	dir := t.TempDir()
	bin := filepath.Join(dir, "gpu-manager")
	os.WriteFile(bin, []byte("#!/bin/sh\n[ \"$1 $2\" = \"json inventory\" ] && echo '"+okReport+"'\n"), 0o755)
	report, _, err := Runner{SSH: "/nonexistent/ssh"}.Inventory(context.Background(), LocalTarget, bin)
	if err != nil || report.Host.Hostname != "n1" {
		t.Fatalf("report=%+v err=%v", report, err)
	}
	_, _, err = Runner{}.Inventory(context.Background(), LocalTarget, filepath.Join(dir, "missing"))
	var rerr *Error
	if !errors.As(err, &rerr) || rerr.Stage != StageRun {
		t.Errorf("없는 실행 파일은 run 단계 실패: %v", err)
	}
}
