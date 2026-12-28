package gpu

import (
	"os"
	"runtime"
	"strconv"
	"strings"
	"time"

	"github.com/NVIDIA/go-nvml/pkg/nvml"

	"gpu-manager/internal/inventory"
)

// CollectInventory reads everything gpu-server shows for this node. 조회만 하고 아무것도 바꾸지 않는다.
// 일부를 읽지 못해도 실패하지 않고, 읽지 못한 사유를 Warnings 에 남긴다.
// (예: GPU 가 전부 vfio-pci 에 묶인 Passthrough 노드는 NVML 이 없어도 PCIDevices 가 채워진다.)
func CollectInventory() inventory.Report {
	r := inventory.Report{
		Schema:       inventory.SchemaVersion,
		CollectedAt:  time.Now().UTC().Truncate(time.Second),
		Source:       "none",
		Host:         hostInfo(),
		GPUs:         []inventory.GPU{},
		PCIDevices:   []inventory.PCIDevice{},
		MigProfiles:  []inventory.MigProfile{},
		MigInstances: []inventory.MigInstance{},
		Mdevs:        []inventory.Mdev{},
		Warnings:     []string{},
	}

	err := withNVML(func(lib nvml.Interface) error {
		r.Source = nvmlSource()
		if v, ret := lib.SystemGetDriverVersion(); ret == nvml.SUCCESS {
			r.DriverVersion = v
		}
		count, ret := lib.DeviceGetCount()
		if ret != nvml.SUCCESS {
			r.Warnings = append(r.Warnings, "GPU 개수 조회 실패: "+nvmlErr(lib, ret))
			return nil
		}
		for i := 0; i < count; i++ {
			dev, ret := lib.DeviceGetHandleByIndex(i)
			if ret != nvml.SUCCESS {
				r.Warnings = append(r.Warnings, "GPU "+strconv.Itoa(i)+" 핸들 조회 실패: "+nvmlErr(lib, ret))
				continue
			}
			r.GPUs = append(r.GPUs, inventoryGPU(readNVMLDevice(i, dev), dev))
		}

		// notes 는 "GPU 1: MIG 모드 꺼짐" 같은 정상 상태라 경고로 올리지 않는다.
		if profiles, _, err := listMigProfilesNVML(lib); err != nil {
			r.Warnings = append(r.Warnings, "MIG 프로파일 조회 실패: "+err.Error())
		} else {
			for _, p := range profiles {
				r.MigProfiles = append(r.MigProfiles, inventory.MigProfile{
					GPU: p.GPU, Name: p.Name, ID: p.ID, Free: p.Free, Total: p.Total, Slices: p.Slices, MemoryMB: p.MemoryMB,
				})
			}
		}
		if rows, _, err := listMigInstancesNVML(lib); err != nil {
			r.Warnings = append(r.Warnings, "MIG 인스턴스 조회 실패: "+err.Error())
		} else {
			for _, row := range rows {
				gpuIdx, _ := strconv.Atoi(row.GPUID)
				r.MigInstances = append(r.MigInstances, inventory.MigInstance{
					GPU: gpuIdx, GI: row.GIID, CI: row.CIID, Profile: row.Profile, Placement: row.Placement,
				})
			}
		}
		return nil
	})
	if err != nil {
		r.Warnings = append(r.Warnings, err.Error())
	}

	if pci := ScanNvidiaPCI(); pci != nil {
		r.PCIDevices = pci
	}
	entries, _ := scanMdevEntries()
	for _, e := range entries {
		m := inventory.Mdev{UUID: e.UUID, PCI: e.PCI, InUse: e.State == "IN-USE"}
		if e.VM != "(none)" {
			m.VM = e.VM
		}
		r.Mdevs = append(r.Mdevs, m)
	}
	// 가짜 GPU 모드에서 sysfs 가 없는 장비(개발용)는 PCI 와 mdev 도 가짜로 채운다.
	if mockRequested() && len(r.PCIDevices) == 0 && len(r.Mdevs) == 0 {
		r.PCIDevices, r.Mdevs = mockPCIDevices(), mockMdevs()
	}
	return r
}

// inventoryGPU converts the TUI's device struct and adds live readings.
func inventoryGPU(d NVMLDevice, dev nvml.Device) inventory.GPU {
	g := inventory.GPU{
		Index: d.Index, Name: d.Name, UUID: d.UUID, Serial: d.Serial,
		PCIBusID: d.PCIBusID, VendorID: d.VendorID, ProductID: d.ProductID,
		MemTotalBytes: d.MemTotal, MemUsedBytes: d.MemUsed,
		MigCapable: d.MigCapable, MigEnabled: d.MigEnabled, MigPending: d.MigPending, MigDevices: d.MigDevices,
	}
	if t, ret := dev.GetTemperature(nvml.TEMPERATURE_GPU); ret == nvml.SUCCESS {
		v := int(t)
		g.TemperatureC = &v
	}
	// MIG 모드가 켜진 GPU 는 사용률을 지원하지 않는다 (ERROR_NOT_SUPPORTED).
	if u, ret := dev.GetUtilizationRates(); ret == nvml.SUCCESS {
		v := int(u.Gpu)
		g.UtilizationPct = &v
	}
	if mw, ret := dev.GetPowerUsage(); ret == nvml.SUCCESS {
		v := float64(mw) / 1000
		g.PowerWatts = &v
	}
	return g
}

func hostInfo() inventory.Host {
	h := inventory.Host{Arch: runtime.GOARCH}
	h.Hostname, _ = os.Hostname()
	if raw, err := os.ReadFile("/proc/sys/kernel/osrelease"); err == nil {
		h.Kernel = strings.TrimSpace(string(raw))
	}
	if raw, err := os.ReadFile("/etc/os-release"); err == nil {
		h.OS = osReleasePrettyName(string(raw))
	}
	return h
}

// osReleasePrettyName extracts PRETTY_NAME from /etc/os-release content.
func osReleasePrettyName(content string) string {
	for _, line := range strings.Split(content, "\n") {
		if v, ok := strings.CutPrefix(line, "PRETTY_NAME="); ok {
			return strings.Trim(strings.TrimSpace(v), `"'`)
		}
	}
	return ""
}
