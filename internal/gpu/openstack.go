package gpu

import (
	"bytes"
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
)

// EnvOpenStackOpenrc는 openrc 절대경로. 설정 시 해당 파일을 source 한 뒤 openstack을 실행한다.
const EnvOpenStackOpenrc = "GPU_MANAGER_OPENSTACK_OPENRC"

// defaultOpenrcBasename 홈 디렉터리에 이 파일이 있으면 자동으로 source 한다 (작업 디렉터리와 무관).
const defaultOpenrcBasename = "contrabass-openrc"

// OSServer is a single OpenStack server (VM) from openstack server list.
type OSServer struct {
	ID     string
	Name   string
	Status string
}

// openrcPathForOpenstack returns openrc path if we should wrap openstack with `source`.
// 우선순위: GPU_MANAGER_OPENSTACK_OPENRC → 존재 시 ~/contrabass-openrc
func openrcPathForOpenstack() (path string, fromEnv bool) {
	env := strings.TrimSpace(os.Getenv(EnvOpenStackOpenrc))
	if env != "" {
		return env, true
	}
	home, err := os.UserHomeDir()
	if err != nil {
		return "", false
	}
	candidate := filepath.Join(home, defaultOpenrcBasename)
	if st, err := os.Stat(candidate); err == nil && !st.IsDir() {
		return candidate, false
	}
	return "", false
}

// RunOpenstackCLI runs `openstack <args...>` with the same openrc policy as GetServerList.
func RunOpenstackCLI(args ...string) (string, error) {
	if len(args) == 0 {
		return "", fmt.Errorf("openstack: 인자 없음")
	}
	openrc, fromEnv := openrcPathForOpenstack()
	if openrc != "" {
		if _, err := os.Stat(openrc); err != nil {
			if fromEnv {
				return "", fmt.Errorf("%s=%q: %w", EnvOpenStackOpenrc, openrc, err)
			}
			return "", err
		}
		var sb strings.Builder
		for i, a := range args {
			if i > 0 {
				sb.WriteByte(' ')
			}
			sb.WriteString(strconv.Quote(a))
		}
		script := fmt.Sprintf(`source %q && exec openstack %s`, openrc, sb.String())
		cmd := exec.Command("bash", "-c", script)
		var out, errOut bytes.Buffer
		cmd.Stdout = &out
		cmd.Stderr = &errOut
		if err := cmd.Run(); err != nil {
			return "", fmt.Errorf("openstack %v (openrc %q): %w (%s)",
				args, openrc, err, strings.TrimSpace(errOut.String()))
		}
		return out.String(), nil
	}
	cmd := exec.Command("openstack", args...)
	var out, errOut bytes.Buffer
	cmd.Stdout = &out
	cmd.Stderr = &errOut
	if err := cmd.Run(); err != nil {
		return "", fmt.Errorf("openstack %v: %w (%s)", args, err, strings.TrimSpace(errOut.String()))
	}
	return out.String(), nil
}

func runOpenstackServerListJSON() ([]byte, error) {
	s, err := RunOpenstackCLI("server", "list", "-f", "json")
	if err != nil {
		return nil, err
	}
	return []byte(s), nil
}

// GetServerList runs `openstack server list -f json` and returns servers.
// ~/contrabass-openrc 가 있으면 자동 source. 아니면 OS_* 가 이미 잡혀 있어야 함.
// 다른 경로는 GPU_MANAGER_OPENSTACK_OPENRC 로 지정.
func GetServerList() ([]OSServer, error) {
	rawJSON, err := runOpenstackServerListJSON()
	if err != nil {
		return nil, err
	}
	var raw []map[string]interface{}
	if err := json.Unmarshal(rawJSON, &raw); err != nil {
		return nil, fmt.Errorf("parse openstack json: %w", err)
	}
	list := make([]OSServer, 0, len(raw))
	for _, m := range raw {
		s := OSServer{}
		if v, ok := m["ID"]; ok {
			s.ID, _ = v.(string)
		} else if v, ok := m["id"]; ok {
			s.ID, _ = v.(string)
		}
		if v, ok := m["Name"]; ok {
			s.Name, _ = v.(string)
		} else if v, ok := m["name"]; ok {
			s.Name, _ = v.(string)
		}
		if v, ok := m["Status"]; ok {
			s.Status, _ = v.(string)
		} else if v, ok := m["status"]; ok {
			s.Status, _ = v.(string)
		}
		list = append(list, s)
	}
	return list, nil
}

// vmNameToOSServer finds OpenStack server that corresponds to libvirt VM name.
// Nova libvirt domain is often "instance-XXXXXXXX" where XXXXXXXX is first 8 chars of instance UUID.
func vmNameToOSServer(vmName string, servers []OSServer) *OSServer {
	if vmName == "" || vmName == "(none)" || len(servers) == 0 {
		return nil
	}
	vmLower := strings.ToLower(vmName)
	for i := range servers {
		s := &servers[i]
		if s.Name == vmName {
			return s
		}
		idNoDash := strings.ReplaceAll(strings.ToLower(s.ID), "-", "")
		if strings.HasPrefix(vmLower, "instance-") {
			hex := strings.TrimPrefix(vmLower, "instance-")
			if len(hex) >= 8 && strings.HasPrefix(idNoDash, hex[:8]) {
				return s
			}
		}
		if strings.Contains(idNoDash, strings.ReplaceAll(vmLower, "-", "")) {
			return s
		}
	}
	return nil
}

// ScanMdevWithOpenStack runs MDEV scan and enriches with OpenStack instance info.
func ScanMdevWithOpenStack() string {
	entries, ghostUUIDs := scanMdevEntries()
	servers, err := GetServerList()
	if err != nil {
		return ScanMdevWithOpenStackFallback(entries, ghostUUIDs, err.Error())
	}
	return formatMdevWithOpenStack(entries, ghostUUIDs, servers)
}

// OpenStackCLIHint는 OpenStack CLI 실패 시 안내( openrc·GPU_MANAGER_OPENSTACK_OPENRC ).
func OpenStackCLIHint() string {
	return openstackFailureHints()
}

func openstackFailureHints() string {
	openrc, fromEnv := openrcPathForOpenstack()
	var b strings.Builder
	b.WriteString("# OpenStack 인증 실패 시:\n")
	b.WriteString(fmt.Sprintf("#   • 홈의 %q 가 있으면 자동으로 source 합니다 (어디서 실행해도 ~/ 기준).\n", defaultOpenrcBasename))
	b.WriteString(fmt.Sprintf("#   • 다른 경로: export %s=/절대경로/openrc\n", EnvOpenStackOpenrc))
	b.WriteString("#   • 또는 터미널에서 먼저 source 한 뒤 OS_* 가 남은 같은 세션에서 실행.\n")
	if openrc != "" {
		b.WriteString(fmt.Sprintf("# (현재 사용 시도한 openrc: %s", openrc))
		if fromEnv {
			b.WriteString(", 환경변수 지정)\n")
		} else {
			b.WriteString(", 홈 디렉터리 기본)\n")
		}
	}
	return b.String()
}

func ScanMdevWithOpenStackFallback(entries []MdevEntry, ghostUUIDs []string, errMsg string) string {
	var b strings.Builder
	b.WriteString("====================================================\n")
	b.WriteString("🔍 MDEV + OpenStack (OpenStack 연동 실패)\n")
	b.WriteString("====================================================\n\n")
	b.WriteString(openstackFailureHints())
	b.WriteString("# " + errMsg + "\n\n")
	if len(entries) > 0 {
		b.WriteString(fmt.Sprintf("%-40s %-12s %-30s %-20s\n", "MDEV UUID", "PCI", "VM", "STATE"))
		b.WriteString("------------------------------------------------------------------------------------------------\n")
		for _, e := range entries {
			state := "🟢 IN-USE"
			if e.State == "GHOST" {
				state = "👻 GHOST"
			}
			b.WriteString(fmt.Sprintf("%-40s %-12s %-30s %-20s\n", e.UUID, e.PCI, e.VM, state))
		}
	}
	b.WriteString("\n✔ 완료.\n")
	return b.String()
}

func formatMdevWithOpenStack(entries []MdevEntry, ghostUUIDs []string, servers []OSServer) string {
	host, _ := os.Hostname()
	var b strings.Builder
	b.WriteString("====================================================\n")
	b.WriteString("🔍 MDEV + OpenStack 인스턴스 매핑 (" + host + ")\n")
	b.WriteString("====================================================\n\n")
	b.WriteString(fmt.Sprintf("%-38s %-10s %-18s %-22s %-10s %-8s\n",
		"MDEV UUID", "PCI", "VM(libvirt)", "OpenStack Name", "Status", "STATE"))
	b.WriteString("------------------------------------------------------------------------------------------------------------------------\n")

	for _, e := range entries {
		state := "🟢 IN-USE"
		if e.State == "GHOST" {
			state = "👻 GHOST"
		}
		osName := "-"
		osStatus := "-"
		if os := vmNameToOSServer(e.VM, servers); os != nil {
			osName = truncate(os.Name, 20)
			osStatus = os.Status
		}
		b.WriteString(fmt.Sprintf("%-38s %-10s %-18s %-22s %-10s %-8s\n",
			truncate(e.UUID, 36), e.PCI, truncate(e.VM, 16), osName, osStatus, state))
	}

	b.WriteString("\n------------------------------------------------------------------------------------------------------------------------\n")
	b.WriteString("🧹 GHOST MDEV CLEANUP COMMANDS\n")
	b.WriteString("------------------------------------------------------------------------------------------------------------------------\n\n")
	if len(ghostUUIDs) == 0 {
		b.WriteString("# No ghost mdev devices found.\n")
	} else {
		for _, u := range ghostUUIDs {
			b.WriteString("mdevctl stop -u " + u + "\n")
		}
	}
	b.WriteString("\n✔ Scan completed safely.\n")
	return b.String()
}

func truncate(s string, max int) string {
	if len(s) <= max {
		return s
	}
	return s[:max-2] + ".."
}

// ServerListWithGPU returns openstack server list with a GPU column (Yes/No).
func ServerListWithGPU() string {
	servers, err := GetServerList()
	if err != nil {
		return "OpenStack 서버 목록 조회 실패.\n\n" + OpenStackCLIHint() + "# " + err.Error()
	}
	entries, _ := scanMdevEntries()
	serverIDHasGPU := make(map[string]bool)
	for _, e := range entries {
		if e.State != "IN-USE" || (e.VM == "" || e.VM == "(none)") {
			continue
		}
		if os := vmNameToOSServer(e.VM, servers); os != nil {
			serverIDHasGPU[os.ID] = true
		}
	}

	var b strings.Builder
	b.WriteString("====================================================\n")
	b.WriteString("🔍 OpenStack 서버 목록 + GPU 사용 여부\n")
	b.WriteString("====================================================\n\n")
	b.WriteString(fmt.Sprintf("%-38s %-24s %-12s %-6s\n", "ID", "Name", "Status", "GPU"))
	b.WriteString("------------------------------------------------------------------------------------------------\n")

	for _, s := range servers {
		gpu := "No"
		if serverIDHasGPU[s.ID] {
			gpu = "Yes"
		}
		b.WriteString(fmt.Sprintf("%-38s %-24s %-12s %-6s\n",
			truncate(s.ID, 36), truncate(s.Name, 22), s.Status, gpu))
	}

	b.WriteString("\n✔ 완료.\n")
	return b.String()
}
