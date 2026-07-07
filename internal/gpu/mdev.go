package gpu

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
)

const mdevDevicesPath = "/sys/bus/mdev/devices"

// MdevEntry holds one MDEV device row for display.
type MdevEntry struct {
	UUID  string
	PCI   string
	VM    string
	State string // "IN-USE" or "GHOST"
}

// ScanMdev returns formatted output and list of ghost UUIDs (for cleanup commands).
func ScanMdev() (output string, ghostUUIDs []string) {
	entries, ghostUUIDs := scanMdevEntries()
	if len(entries) == 0 {
		host, _ := os.Hostname()
		output = fmt.Sprintf("====================================================\n")
		output += fmt.Sprintf("🔍 SYSFS MDEV → VM MAPPING (%s)\n", host)
		output += fmt.Sprintf("====================================================\n\n")
		output += "# No mdev devices found under " + mdevDevicesPath + "\n\n"
		output += "✔ Scan completed safely.\n"
		return output, nil
	}

	host, _ := os.Hostname()
	var b strings.Builder
	b.WriteString("====================================================\n")
	b.WriteString(fmt.Sprintf("🔍 SYSFS MDEV → VM MAPPING (%s)\n", host))
	b.WriteString("====================================================\n\n")
	b.WriteString(fmt.Sprintf("%-40s %-12s %-30s %-20s\n", "MDEV UUID", "PCI", "VM", "STATE"))
	b.WriteString("------------------------------------------------------------------------------------------------\n")

	for _, e := range entries {
		state := "🟢 IN-USE"
		if e.State == "GHOST" {
			state = "👻 GHOST"
		}
		b.WriteString(fmt.Sprintf("%-40s %-12s %-30s %-20s\n", e.UUID, e.PCI, e.VM, state))
	}

	b.WriteString("\n------------------------------------------------------------------------------------------------\n")
	b.WriteString("🧹 GHOST MDEV CLEANUP COMMANDS\n")
	b.WriteString("------------------------------------------------------------------------------------------------\n\n")

	if len(ghostUUIDs) == 0 {
		b.WriteString("# No ghost mdev devices found.\n")
	} else {
		b.WriteString("# The following mdev devices exist in sysfs but are not attached to any VM.\n")
		b.WriteString("# You may safely remove them using the commands below.\n\n")
		for _, u := range ghostUUIDs {
			b.WriteString(fmt.Sprintf("mdevctl stop -u %s\n", u))
		}
	}

	b.WriteString("\n✔ Scan completed safely.\n")
	return b.String(), ghostUUIDs
}

func scanMdevEntries() (entries []MdevEntry, ghostUUIDs []string) {
	dirs, err := os.ReadDir(mdevDevicesPath)
	if err != nil {
		return nil, nil
	}

	for _, d := range dirs {
		uuid := d.Name()
		if uuid == "" || uuid == "." || uuid == ".." {
			continue
		}
		// /sys/bus/mdev/devices/ 항목은 대부분 심볼릭 링크이므로 IsDir()로 걸르면 안 됨
		path := filepath.Join(mdevDevicesPath, uuid)
		link, err := os.Readlink(path)
		if err != nil {
			continue
		}
		// readlink gives e.g. ../../../devices/.../0000:00:00.0/...; we want the PCI part
		pci := pciFromReadlink(link)

		inUse, vmName := mdevInUseByVM(uuid)
		vm := vmName
		if vm == "" {
			vm = "(none)"
		}

		state := "GHOST"
		if inUse {
			state = "IN-USE"
		} else {
			ghostUUIDs = append(ghostUUIDs, uuid)
		}

		entries = append(entries, MdevEntry{UUID: uuid, PCI: pci, VM: vm, State: state})
	}
	return entries, ghostUUIDs
}

func pciFromReadlink(link string) string {
	parts := strings.Split(link, "/")
	for i := len(parts) - 1; i >= 0; i-- {
		p := parts[i]
		if len(p) >= 12 && p[4] == ':' && strings.Contains(p, ":") {
			return p
		}
	}
	return ""
}

// mdevInUseByVM returns whether the mdev uuid is used by a qemu process and the VM name if found.
func mdevInUseByVM(uuid string) (inUse bool, vmName string) {
	// Check if any qemu process references this uuid
	cmd := exec.Command("ps", "-eo", "pid,cmd")
	out, err := cmd.Output()
	if err != nil {
		return false, ""
	}
	lines := strings.Split(string(out), "\n")
	var qemuPID string
	for _, line := range lines {
		if strings.Contains(line, "qemu-system") && strings.Contains(line, uuid) {
			fields := strings.Fields(line)
			if len(fields) >= 1 {
				qemuPID = fields[0]
				break
			}
		}
	}
	if qemuPID == "" {
		return false, ""
	}

	// Find VM name that contains this uuid in its XML
	cmd = exec.Command("virsh", "list", "--all", "--name")
	out, err = cmd.Output()
	if err != nil {
		return true, "(unknown)"
	}
	for _, name := range strings.Split(strings.TrimSpace(string(out)), "\n") {
		name = strings.TrimSpace(name)
		if name == "" {
			continue
		}
		cmd = exec.Command("virsh", "dumpxml", name)
		xmlOut, err := cmd.Output()
		if err != nil {
			continue
		}
		if strings.Contains(string(xmlOut), uuid) {
			return true, name
		}
	}
	return true, "(unknown)"
}

// MdevRelease runs mdevctl stop for all ghost MDEV UUIDs and returns command output.
func MdevRelease() string {
	_, ghostUUIDs := scanMdevEntries()
	if len(ghostUUIDs) == 0 {
		return "🧹 MDEV 자원 해제\n\n# 해제할 ghost mdev가 없습니다.\n"
	}
	var b strings.Builder
	b.WriteString("🧹 MDEV 자원 해제 (mdevctl stop)\n\n")
	for _, u := range ghostUUIDs {
		cmd := exec.Command("mdevctl", "stop", "-u", u)
		out, err := cmd.CombinedOutput()
		if err != nil {
			b.WriteString(fmt.Sprintf("mdevctl stop -u %s → Error: %v\n%s", u, err, out))
		} else {
			b.WriteString(fmt.Sprintf("mdevctl stop -u %s → OK\n", u))
		}
	}
	return b.String()
}
