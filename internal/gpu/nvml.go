package gpu

import (
	"fmt"
	"os"
	"strings"

	"github.com/NVIDIA/go-nvml/pkg/nvml"
)

// NVMLDevice is one physical GPU as reported by NVML (libnvidia-ml.so.1).
type NVMLDevice struct {
	Index      int
	Name       string
	UUID       string
	Serial     string
	PCIBusID   string // 예: 00000000:C9:00.0
	VendorID   string // 예: 10de
	ProductID  string // 예: 2321
	MemTotal   uint64 // bytes
	MemUsed    uint64 // bytes
	MigCapable bool
	MigEnabled bool // 현재 MIG 모드
	MigPending bool // 재부팅/리셋 후 적용될 MIG 모드
	MigDevices int  // 현재 존재하는 MIG 디바이스 수
}

// NVMLInfo is host-level NVML information plus all devices.
type NVMLInfo struct {
	DriverVersion string
	Devices       []NVMLDevice
}

// withNVML initializes NVML, runs fn, and shuts NVML down.
// 드라이버가 없거나 libnvidia-ml.so.1 을 못 찾으면 에러를 반환한다 (panic 없음).
func withNVML(fn func(lib nvml.Interface) error) error {
	lib := openNVML()
	if ret := lib.Init(); ret != nvml.SUCCESS {
		if ret == nvml.ERROR_LIBRARY_NOT_FOUND {
			return fmt.Errorf("NVML 초기화 실패: libnvidia-ml.so.1 을 찾을 수 없습니다 (NVIDIA 드라이버 설치 확인)")
		}
		return fmt.Errorf("NVML 초기화 실패: %s", lib.ErrorString(ret))
	}
	defer lib.Shutdown()
	return fn(lib)
}

// openNVML returns the real library, or the fake one when GPU_MANAGER_MOCK asks for it.
func openNVML() nvml.Interface {
	if mockRequested() {
		// mock 디바이스는 v2 프로파일 조회를 지원하지 않는다. 파생 이름을 쓴다.
		migProfileNameV2 = func(nvml.Device, int) (string, bool) { return "", false }
		return newMockNVML()
	}
	return nvml.New()
}

// nvmlSource names where GPU data came from, for inventory.Report.Source.
func nvmlSource() string {
	if mockRequested() {
		return "mock"
	}
	return "nvml"
}

// GetNVMLInfo returns driver version and per-GPU info via NVML.
func GetNVMLInfo() (NVMLInfo, error) {
	var info NVMLInfo
	err := withNVML(func(lib nvml.Interface) error {
		if v, ret := lib.SystemGetDriverVersion(); ret == nvml.SUCCESS {
			info.DriverVersion = v
		}
		count, ret := lib.DeviceGetCount()
		if ret != nvml.SUCCESS {
			return fmt.Errorf("GPU 개수 조회 실패: %s", lib.ErrorString(ret))
		}
		for i := 0; i < count; i++ {
			dev, ret := lib.DeviceGetHandleByIndex(i)
			if ret != nvml.SUCCESS {
				return fmt.Errorf("GPU %d 핸들 조회 실패: %s", i, lib.ErrorString(ret))
			}
			info.Devices = append(info.Devices, readNVMLDevice(i, dev))
		}
		return nil
	})
	return info, err
}

// readNVMLDevice reads one device. 지원되지 않는 항목은 빈 값으로 둔다.
func readNVMLDevice(index int, dev nvml.Device) NVMLDevice {
	d := NVMLDevice{Index: index}
	if v, ret := dev.GetName(); ret == nvml.SUCCESS {
		d.Name = v
	}
	if v, ret := dev.GetUUID(); ret == nvml.SUCCESS {
		d.UUID = v
	}
	if v, ret := dev.GetSerial(); ret == nvml.SUCCESS {
		d.Serial = v
	}
	if pci, ret := dev.GetPciInfo(); ret == nvml.SUCCESS {
		d.PCIBusID = int8String(pci.BusId[:])
		// PciDeviceId = (product << 16) | vendor
		d.VendorID = fmt.Sprintf("%04x", pci.PciDeviceId&0xffff)
		d.ProductID = fmt.Sprintf("%04x", pci.PciDeviceId>>16)
	}
	if mem, ret := dev.GetMemoryInfo(); ret == nvml.SUCCESS {
		d.MemTotal = mem.Total
		d.MemUsed = mem.Used
	}
	// MIG 미지원 GPU는 ERROR_NOT_SUPPORTED 를 돌려준다.
	if cur, pending, ret := dev.GetMigMode(); ret == nvml.SUCCESS {
		d.MigCapable = true
		d.MigEnabled = cur == nvml.DEVICE_MIG_ENABLE
		d.MigPending = pending == nvml.DEVICE_MIG_ENABLE
	}
	if d.MigEnabled {
		if max, ret := dev.GetMaxMigDeviceCount(); ret == nvml.SUCCESS {
			for j := 0; j < max; j++ {
				if _, ret := dev.GetMigDeviceHandleByIndex(j); ret == nvml.SUCCESS {
					d.MigDevices++
				}
			}
		}
	}
	return d
}

func int8String(b []int8) string {
	var sb strings.Builder
	for _, c := range b {
		if c == 0 {
			break
		}
		sb.WriteByte(byte(c))
	}
	return sb.String()
}

// NVMLDeviceList returns a formatted GPU list for the TUI.
func NVMLDeviceList() string {
	host, _ := os.Hostname()
	var b strings.Builder
	b.WriteString("====================================================\n")
	b.WriteString(fmt.Sprintf("🔍 GPU 목록 (NVML) (%s)\n", host))
	b.WriteString("====================================================\n\n")

	info, err := GetNVMLInfo()
	if err != nil {
		b.WriteString("# " + err.Error() + "\n")
		return b.String()
	}
	b.WriteString("Driver: " + info.DriverVersion + "\n\n")
	if len(info.Devices) == 0 {
		b.WriteString("# NVML에 보이는 GPU가 없습니다 (vfio-pci에 바인딩된 Passthrough GPU는 표시되지 않습니다).\n")
		return b.String()
	}

	b.WriteString(fmt.Sprintf("%-4s %-28s %-18s %-10s %-16s %-14s\n", "IDX", "NAME", "PCI", "VEN:PROD", "MEM used/total", "MIG"))
	b.WriteString("------------------------------------------------------------------------------------------------\n")
	for _, d := range info.Devices {
		b.WriteString(fmt.Sprintf("%-4d %-28s %-18s %-10s %-16s %-14s\n",
			d.Index, truncate(d.Name, 28), d.PCIBusID, d.VendorID+":"+d.ProductID,
			fmt.Sprintf("%d/%d MiB", d.MemUsed>>20, d.MemTotal>>20), migModeLabel(d)))
		b.WriteString("     UUID: " + d.UUID + "\n")
	}
	b.WriteString("\n✔ 완료.\n")
	return b.String()
}

func migModeLabel(d NVMLDevice) string {
	if !d.MigCapable {
		return "미지원"
	}
	label := "off"
	if d.MigEnabled {
		label = fmt.Sprintf("on (%d개)", d.MigDevices)
	}
	if d.MigEnabled != d.MigPending {
		label += " *pending"
	}
	return label
}
