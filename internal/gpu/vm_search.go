package gpu

import (
	"fmt"
	"os"
	"strings"
)

// SearchVMGPU searches for VMs matching the query and shows their GPU usage.
// Match is case-insensitive partial match against:
//   - libvirt VM name (e.g. instance-0000084c)
//   - OpenStack server name
//   - OpenStack server ID (UUID)
func SearchVMGPU(query string) string {
	query = strings.TrimSpace(query)
	if query == "" {
		return "검색어를 입력하세요.\n"
	}
	q := strings.ToLower(query)

	entries, _ := scanMdevEntries()

	var b strings.Builder
	host, _ := os.Hostname()
	b.WriteString("====================================================\n")
	b.WriteString(fmt.Sprintf("🔍 VM GPU 검색 결과 (%s)\n", host))
	b.WriteString("====================================================\n\n")
	b.WriteString("검색어: \"" + query + "\"\n\n")

	servers, osErr := GetServerList()

	type matchRow struct {
		MdevUUID    string
		PCI         string
		LibvirtVM   string
		State       string
		OSServerID  string
		OSName      string
		OSStatus    string
	}

	var matches []matchRow
	matchedOSIDs := make(map[string]bool)

	for _, e := range entries {
		row := matchRow{
			MdevUUID:  e.UUID,
			PCI:       e.PCI,
			LibvirtVM: e.VM,
			State:     e.State,
		}

		var osServer *OSServer
		if e.VM != "" && e.VM != "(none)" {
			osServer = vmNameToOSServer(e.VM, servers)
		}
		if osServer != nil {
			row.OSServerID = osServer.ID
			row.OSName = osServer.Name
			row.OSStatus = osServer.Status
		}

		matched := false
		if strings.Contains(strings.ToLower(e.VM), q) {
			matched = true
		}
		if osServer != nil {
			if strings.Contains(strings.ToLower(osServer.Name), q) {
				matched = true
			}
			if strings.Contains(strings.ToLower(osServer.ID), q) {
				matched = true
			}
		}

		if matched {
			matches = append(matches, row)
			if osServer != nil {
				matchedOSIDs[osServer.ID] = true
			}
		}
	}

	var noGPUMatches []OSServer
	if osErr == nil {
		for _, s := range servers {
			if matchedOSIDs[s.ID] {
				continue
			}
			if strings.Contains(strings.ToLower(s.Name), q) ||
				strings.Contains(strings.ToLower(s.ID), q) {
				noGPUMatches = append(noGPUMatches, s)
			}
		}
	}

	if len(matches) == 0 && len(noGPUMatches) == 0 {
		b.WriteString("# 매칭되는 VM을 찾을 수 없습니다.\n")
		if osErr != nil {
			b.WriteString("\n" + OpenStackCLIHint())
			b.WriteString("# OpenStack 조회 실패: " + osErr.Error() + "\n")
		}
		b.WriteString("\n✔ 완료.\n")
		return b.String()
	}

	if len(matches) > 0 {
		b.WriteString("📌 GPU 사용 중인 VM\n")
		b.WriteString("------------------------------------------------------------------------------------------------\n\n")

		for i, m := range matches {
			if i > 0 {
				b.WriteString("\n")
			}
			b.WriteString(fmt.Sprintf("  [#%d] %s\n", i+1, displayVMName(m)))
			if m.OSServerID != "" {
				b.WriteString("       OpenStack ID:   " + m.OSServerID + "\n")
				b.WriteString("       OpenStack Name: " + m.OSName + "\n")
				b.WriteString("       Status:         " + m.OSStatus + "\n")
			} else {
				b.WriteString("       (OpenStack 매핑 없음)\n")
			}
			b.WriteString("       libvirt:        " + m.LibvirtVM + "\n")

			state := "🟢 IN-USE"
			if m.State == "GHOST" {
				state = "👻 GHOST"
			}
			b.WriteString("\n       사용 중인 GPU:\n")
			b.WriteString("         • MDEV UUID: " + m.MdevUUID + "\n")
			b.WriteString("         • PCI:       " + m.PCI + "\n")
			b.WriteString("         • State:     " + state + "\n")
		}
		b.WriteString("\n")
	}

	if len(noGPUMatches) > 0 {
		b.WriteString("\n📋 매칭되지만 GPU 미사용 VM\n")
		b.WriteString("------------------------------------------------------------------------------------------------\n\n")
		for _, s := range noGPUMatches {
			b.WriteString("  • " + s.Name + "  (" + s.Status + ")\n")
			b.WriteString("    ID: " + s.ID + "\n")
		}
		b.WriteString("\n")
	}

	if osErr != nil {
		b.WriteString("\n⚠️  OpenStack 조회 실패 (libvirt 정보만 표시):\n")
		b.WriteString("# " + osErr.Error() + "\n\n")
		b.WriteString(OpenStackCLIHint())
	}

	b.WriteString("✔ 완료.\n")
	return b.String()
}

func displayVMName(m struct {
	MdevUUID    string
	PCI         string
	LibvirtVM   string
	State       string
	OSServerID  string
	OSName      string
	OSStatus    string
}) string {
	if m.OSName != "" {
		return m.OSName
	}
	return m.LibvirtVM
}
