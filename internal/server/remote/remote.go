// Package remote runs gpu-manager on a GPU node and returns what it printed.
//
// 접속은 이 장비의 ssh 명령에 맡긴다. 그래서 ~/.ssh/config 의 ProxyJump(Bastion)와
// ssh-agent 가 그대로 쓰이고, gpu-server 는 키나 비밀번호를 보관하지 않는다.
package remote

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os/exec"
	"regexp"
	"strings"
	"time"

	"gpu-manager/internal/inventory"
)

// LocalTarget 은 ssh 를 거치지 않고 이 장비에서 바로 실행한다는 뜻이다.
const LocalTarget = "local"

// 수집 단계. 화면이 "어디까지 됐는지"를 보여주는 데 쓴다.
const (
	StageConnect = "connect" // 노드까지 연결
	StageAuth    = "auth"    // SSH 인증, 호스트 키
	StageRun     = "run"     // gpu-manager 실행
	StageParse   = "parse"   // 출력 해석
)

// 대상과 명령은 그대로 ssh 인자와 원격 셸 명령이 된다. 옵션이나 셸 문법으로 읽힐 수 있는 글자는 받지 않는다.
var (
	targetRe  = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9._-]*(@[A-Za-z0-9][A-Za-z0-9._-]*)?$`)
	commandRe = regexp.MustCompile(`^[A-Za-z0-9/._][A-Za-z0-9/._=-]*( [A-Za-z0-9/._=-]+)*$`)
)

// ValidateTarget reports why target cannot be used, or "".
func ValidateTarget(target string) string {
	if target == LocalTarget {
		return ""
	}
	if len(target) > 255 || !targetRe.MatchString(target) {
		return "접속 대상은 SSH 설정의 Host 이름이나 user@host 형식이어야 합니다 (영문, 숫자, . _ - 만 사용)."
	}
	return ""
}

// ValidateCommand reports why command cannot be used, or "".
func ValidateCommand(command string) string {
	if len(command) > 255 || !commandRe.MatchString(command) {
		return "실행 명령에는 영문, 숫자, / . _ = - 와 한 칸 공백만 쓸 수 있습니다. 예: sudo -n /usr/local/bin/gpu-manager"
	}
	return ""
}

// Error is a failed collection, with the stage it stopped at.
type Error struct {
	Stage  string
	Reason string // 운영자에게 보여줄 사유
	Hint   string // 다음에 해볼 일. 없을 수 있다
}

func (e *Error) Error() string { return e.Reason }

// Runner 는 테스트에서 ssh 실행 부분을 바꿔 끼우기 위한 것이다.
type Runner struct {
	// SSH 는 ssh 실행 파일 경로. 비어 있으면 "ssh".
	SSH string
	// ConnectTimeout 은 ssh 의 연결 제한 시간(초).
	ConnectTimeout int
}

// Inventory runs `<command> json inventory` on the target and parses the report.
// raw 는 저장용 원문이다.
func (r Runner) Inventory(ctx context.Context, target, command string) (report inventory.Report, raw []byte, err error) {
	if msg := ValidateTarget(target); msg != "" {
		return report, nil, &Error{Stage: StageConnect, Reason: msg}
	}
	if msg := ValidateCommand(command); msg != "" {
		return report, nil, &Error{Stage: StageRun, Reason: msg}
	}

	var cmd *exec.Cmd
	if target == LocalTarget {
		argv := append(strings.Split(command, " "), "json", "inventory")
		cmd = exec.CommandContext(ctx, argv[0], argv[1:]...)
	} else {
		sshBin := r.SSH
		if sshBin == "" {
			sshBin = "ssh"
		}
		timeout := r.ConnectTimeout
		if timeout <= 0 {
			timeout = 8
		}
		// BatchMode: 비밀번호나 호스트 키를 묻지 않고 바로 실패한다. 호스트 키 정책은 사용자의 ssh 설정을 따른다.
		cmd = exec.CommandContext(ctx, sshBin,
			"-o", "BatchMode=yes",
			"-o", fmt.Sprintf("ConnectTimeout=%d", timeout),
			"-T", target, command+" json inventory")
	}
	cmd.WaitDelay = 2 * time.Second
	var stdout, stderr bytes.Buffer
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr

	if runErr := cmd.Run(); runErr != nil {
		return report, nil, classify(ctx, target, command, runErr, stderr.String())
	}
	raw = bytes.TrimSpace(stdout.Bytes())
	if err := json.Unmarshal(raw, &report); err != nil {
		return report, nil, &Error{
			Stage:  StageParse,
			Reason: "gpu-manager 의 출력을 JSON 으로 읽지 못했습니다: " + firstLine(string(raw)),
			Hint:   "노드의 gpu-manager 가 `json inventory` 를 지원하는 버전인지 확인하세요.",
		}
	}
	if report.Schema != inventory.SchemaVersion {
		return report, nil, &Error{
			Stage:  StageParse,
			Reason: fmt.Sprintf("노드의 gpu-manager 출력 형식(%d)이 서버가 아는 형식(%d)과 다릅니다.", report.Schema, inventory.SchemaVersion),
			Hint:   "노드의 gpu-manager 와 gpu-server 를 같은 버전으로 맞추세요.",
		}
	}
	return report, raw, nil
}

// classify turns an exec failure into the stage it stopped at and a reason an operator can act on.
func classify(ctx context.Context, target, command string, runErr error, stderr string) *Error {
	msg := lastLine(stderr)
	if ctx.Err() != nil {
		return &Error{Stage: StageRun, Reason: "제한 시간 안에 끝나지 않았습니다.", Hint: msg}
	}
	var exitErr *exec.ExitError
	if !errors.As(runErr, &exitErr) {
		// 실행 파일 자체를 찾지 못한 경우.
		if target == LocalTarget {
			return &Error{Stage: StageRun, Reason: "이 장비에서 `" + command + "` 를 실행할 수 없습니다: " + runErr.Error()}
		}
		return &Error{Stage: StageConnect, Reason: "ssh 명령을 실행할 수 없습니다: " + runErr.Error()}
	}
	code := exitErr.ExitCode()
	lower := strings.ToLower(stderr)

	// ssh 는 접속 단계의 실패를 모두 255 로 돌려준다. 그 밖의 값은 원격 명령의 종료 코드다.
	if target != LocalTarget && code == 255 {
		switch {
		case strings.Contains(lower, "permission denied"):
			return &Error{Stage: StageAuth, Reason: "SSH 인증이 거부되었습니다: " + msg,
				Hint: "ssh-agent 에 키가 올라가 있는지, 노드의 authorized_keys 에 공개 키가 있는지 확인하세요."}
		case strings.Contains(lower, "host key verification failed"), strings.Contains(lower, "remote host identification has changed"):
			return &Error{Stage: StageAuth, Reason: "호스트 키를 확인하지 못했습니다: " + msg,
				Hint: "터미널에서 `ssh " + target + "` 로 한 번 접속해 호스트 키를 확인한 뒤 다시 시도하세요."}
		case strings.Contains(lower, "could not resolve hostname"):
			return &Error{Stage: StageConnect, Reason: "접속 대상의 이름을 찾지 못했습니다: " + msg,
				Hint: "~/.ssh/config 의 Host 이름이나 주소를 확인하세요."}
		default:
			return &Error{Stage: StageConnect, Reason: "노드에 연결하지 못했습니다: " + msg,
				Hint: "노드가 켜져 있는지, Bastion 과 방화벽을 거쳐 22번 포트에 닿는지 확인하세요."}
		}
	}
	switch {
	case code == 127 || strings.Contains(lower, "command not found"):
		return &Error{Stage: StageRun, Reason: "노드에 gpu-manager 가 없습니다: " + msg,
			Hint: "노드에 gpu-manager 를 설치하거나 실행 명령에 전체 경로를 적으세요."}
	case strings.Contains(lower, "a password is required"), strings.Contains(lower, "a terminal is required"):
		return &Error{Stage: StageRun, Reason: "sudo 가 비밀번호를 요구합니다: " + msg,
			Hint: "해당 계정이 gpu-manager 를 비밀번호 없이 sudo 로 실행할 수 있게 하거나, sudo 없이 실행하세요."}
	case code == 2 && strings.Contains(stderr, "gpu-manager"):
		return &Error{Stage: StageRun, Reason: "노드의 gpu-manager 가 `json inventory` 를 지원하지 않습니다.",
			Hint: "노드의 gpu-manager 를 새 버전으로 교체하세요."}
	}
	return &Error{Stage: StageRun, Reason: fmt.Sprintf("gpu-manager 가 실패했습니다 (종료 코드 %d): %s", code, msg)}
}

func lastLine(s string) string {
	lines := strings.Split(strings.TrimSpace(s), "\n")
	return truncate(strings.TrimSpace(lines[len(lines)-1]))
}

func firstLine(s string) string {
	line, _, _ := strings.Cut(strings.TrimSpace(s), "\n")
	return truncate(strings.TrimSpace(line))
}

func truncate(s string) string {
	if s == "" {
		return "(출력 없음)"
	}
	if r := []rune(s); len(r) > 200 {
		return string(r[:200]) + "…"
	}
	return s
}
