package gpu

import (
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"

	"gpu-manager/internal/inventory"
)

// sysfsPCIDevices 는 테스트에서 임시 디렉터리로 바꾼다.
var sysfsPCIDevices = "/sys/bus/pci/devices"

const nvidiaVendorID = "10de"

// ScanNvidiaPCI lists NVIDIA display devices from sysfs with the driver each is bound to.
// NVML 과 달리 vfio-pci 에 바인딩된 Passthrough GPU 도 나온다. sysfs 가 없으면 nil.
func ScanNvidiaPCI() []inventory.PCIDevice {
	entries, err := os.ReadDir(sysfsPCIDevices)
	if err != nil {
		return nil
	}
	var out []inventory.PCIDevice
	for _, e := range entries {
		dir := filepath.Join(sysfsPCIDevices, e.Name())
		if sysfsHex(dir, "vendor") != nvidiaVendorID {
			continue
		}
		// class 는 0x030000(VGA) 또는 0x030200(3D). 03xx 가 아니면 GPU 의 오디오·USB 기능이다.
		class := sysfsHex(dir, "class")
		if len(class) < 4 || class[:2] != "03" {
			continue
		}
		d := inventory.PCIDevice{
			Address:    e.Name(),
			VendorID:   nvidiaVendorID,
			ProductID:  sysfsHex(dir, "device"),
			Class:      class[:4],
			Driver:     sysfsLinkBase(dir, "driver"),
			IOMMUGroup: sysfsLinkBase(dir, "iommu_group"),
		}
		if raw, err := os.ReadFile(filepath.Join(dir, "numa_node")); err == nil {
			// NUMA 정보가 없는 시스템은 -1 을 돌려준다.
			if n, err := strconv.Atoi(strings.TrimSpace(string(raw))); err == nil && n >= 0 {
				d.NUMANode = &n
			}
		}
		out = append(out, d)
	}
	sort.Slice(out, func(a, b int) bool { return out[a].Address < out[b].Address })
	return out
}

// sysfsHex reads a sysfs attribute like "0x10de\n" and returns "10de".
func sysfsHex(dir, name string) string {
	raw, err := os.ReadFile(filepath.Join(dir, name))
	if err != nil {
		return ""
	}
	return strings.TrimPrefix(strings.ToLower(strings.TrimSpace(string(raw))), "0x")
}

func sysfsLinkBase(dir, name string) string {
	link, err := os.Readlink(filepath.Join(dir, name))
	if err != nil {
		return ""
	}
	return filepath.Base(link)
}
