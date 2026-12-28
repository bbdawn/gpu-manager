package gpu

import (
	"fmt"
	"os"

	"gpu-manager/internal/inventory"

	"github.com/NVIDIA/go-nvml/pkg/nvml"
	"github.com/NVIDIA/go-nvml/pkg/nvml/mock/dgxa100"
)

// mockEnv 를 "dgxa100" 으로 두면 실제 드라이버 대신 가짜 A100 8장을 쓴다.
// GPU 가 없는 개발 장비에서 gpu-server 와 화면을 끝까지 돌려 보기 위한 것이다.
// 가짜 값은 Report.Source 가 "mock" 으로 나오므로 실제 값과 섞이지 않는다.
// 프로세스마다 새로 만들어지므로 생성·삭제 결과는 다음 실행에 남지 않는다.
const mockEnv = "GPU_MANAGER_MOCK"

// mockBuses 는 가짜 GPU 8장의 PCI 버스 번호.
var mockBuses = []int{0x07, 0x0f, 0x47, 0x4e, 0x87, 0x90, 0xb7, 0xbd}

// mockPCIDevices 는 sysfs 가 없는 개발 장비에서 쓰는 가짜 PCI 목록이다.
// NVML 에 보이는 8장(nvidia) 외에 Passthrough 용 2장(vfio-pci)과 드라이버가 없는 1장을 둔다.
func mockPCIDevices() []inventory.PCIDevice {
	var out []inventory.PCIDevice
	for i, bus := range mockBuses {
		numa := i / 4
		out = append(out, inventory.PCIDevice{Address: fmt.Sprintf("0000:%02x:00.0", bus), VendorID: "10de", ProductID: "20b0", Class: "0302",
			Driver: "nvidia", IOMMUGroup: fmt.Sprint(20 + i), NUMANode: &numa})
	}
	one := 1
	return append(out,
		inventory.PCIDevice{Address: "0000:c1:00.0", VendorID: "10de", ProductID: "2330", Class: "0302", Driver: "vfio-pci", IOMMUGroup: "61", NUMANode: &one},
		inventory.PCIDevice{Address: "0000:c9:00.0", VendorID: "10de", ProductID: "2330", Class: "0302", Driver: "vfio-pci", IOMMUGroup: "62", NUMANode: &one},
		inventory.PCIDevice{Address: "0000:d1:00.0", VendorID: "10de", ProductID: "2330", Class: "0302", IOMMUGroup: "63", NUMANode: &one},
	)
}

// mockMdevs 는 가짜 mdev 목록이다. 하나는 VM 에 연결되지 않은 orphan 이다.
func mockMdevs() []inventory.Mdev {
	return []inventory.Mdev{
		{UUID: "3f1c2a6e-8b1d-4c57-9a52-0d6f4b7a1e01", PCI: "0000:07:00.4", VM: "instance-000004a1", InUse: true},
		{UUID: "9d7e5b20-41c3-4f0a-b6d8-2a9c1e3f5b02", PCI: "0000:07:00.5", VM: "instance-000004a7", InUse: true},
		{UUID: "c84a1f93-6e2b-4d15-8f70-5b3e9d2c7a03", PCI: "0000:0f:00.4"},
	}
}

func mockRequested() bool { return os.Getenv(mockEnv) == "dgxa100" }

// newMockNVML builds the fake server: GPU 0 has MIG on with two instances, GPU 1 has MIG on and empty.
func newMockNVML() nvml.Interface {
	srv := dgxa100.New()
	srv.ErrorStringFunc = func(ret nvml.Return) string { return ret.Error() }
	for i, d := range srv.Devices {
		dev := d.(*dgxa100.Device)
		idx := i
		// mock 이 구현하지 않은 조회는 호출하면 panic 하므로, 수집에 쓰는 것은 모두 채운다.
		dev.GetSerialFunc = func() (string, nvml.Return) { return "", nvml.ERROR_NOT_SUPPORTED }
		pciInfo := dev.GetPciInfoFunc
		dev.GetPciInfoFunc = func() (nvml.PciInfo, nvml.Return) {
			info, ret := pciInfo()
			for j, c := range []byte(fmt.Sprintf("00000000:%02X:00.0", mockBuses[idx%len(mockBuses)])) {
				info.BusId[j] = int8(c)
			}
			return info, ret
		}
		dev.GetTemperatureFunc = func(nvml.TemperatureSensors) (uint32, nvml.Return) { return uint32(41 + idx*3), nvml.SUCCESS }
		dev.GetPowerUsageFunc = func() (uint32, nvml.Return) { return uint32(62000 + idx*9000), nvml.SUCCESS }
		dev.GetUtilizationRatesFunc = func() (nvml.Utilization, nvml.Return) {
			if cur, _, _ := dev.GetMigMode(); cur == nvml.DEVICE_MIG_ENABLE {
				return nvml.Utilization{}, nvml.ERROR_NOT_SUPPORTED
			}
			return nvml.Utilization{Gpu: uint32(idx * 11 % 100)}, nvml.SUCCESS
		}
		dev.GetMaxMigDeviceCountFunc = func() (int, nvml.Return) { return 7, nvml.SUCCESS }
		dev.GetMigDeviceHandleByIndexFunc = func(n int) (nvml.Device, nvml.Return) {
			gis, err := enumMigInstances(srv, dev)
			if err != nil || n >= len(gis) {
				return nil, nvml.ERROR_NOT_FOUND
			}
			return dev, nvml.SUCCESS
		}
		dev.GetGpuInstanceRemainingCapacityFunc = func(info *nvml.GpuInstanceProfileInfo) (int, nvml.Return) {
			used := 0
			if gis, err := enumMigInstances(srv, dev); err == nil {
				for _, g := range gis {
					used += int(g.profile.SliceCount) // mock 은 Placement 를 채우지 않는다
				}
			}
			if info.SliceCount == 0 {
				return 0, nvml.SUCCESS
			}
			return min(int(info.InstanceCount), (7-used)/int(info.SliceCount)), nvml.SUCCESS
		}
		if i < 2 {
			dev.SetMigMode(nvml.DEVICE_MIG_ENABLE)
		}
	}
	// GPU 0: 3g.20gb 하나와 1g.5gb 하나. 프로파일 ID 는 mock 이 정한 값을 그대로 쓴다.
	if dev, ret := srv.DeviceGetHandleByIndex(0); ret == nvml.SUCCESS {
		// mock 의 CreateGpuInstance 는 위치를 비워 두므로, 앞에서부터 차례로 놓는다.
		if d, ok := dev.(*dgxa100.Device); ok {
			next := uint32(0)
			d.CreateGpuInstanceFunc = func(info *nvml.GpuInstanceProfileInfo) (nvml.GpuInstance, nvml.Return) {
				gi, ret := d.CreateGpuInstanceWithPlacement(info, &nvml.GpuInstancePlacement{Start: next, Size: info.SliceCount})
				if ret == nvml.SUCCESS {
					next += info.SliceCount
				}
				return gi, ret
			}
		}
		for _, idx := range []int{nvml.GPU_INSTANCE_PROFILE_3_SLICE, nvml.GPU_INSTANCE_PROFILE_1_SLICE} {
			if info, ret := dev.GetGpuInstanceProfileInfo(idx); ret == nvml.SUCCESS {
				createMigInstanceNVML(srv, 0, info.Id)
			}
		}
	}
	return srv
}
