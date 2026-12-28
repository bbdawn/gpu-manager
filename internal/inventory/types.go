// Package inventory defines the JSON a GPU node reports to gpu-server.
//
// 노드의 `gpu-manager json inventory` 가 이 구조를 출력하고, gpu-server 가 그대로 읽는다.
// cgo 가 필요한 패키지를 import 하지 않는다 (서버는 NVML 없이 빌드된다).
package inventory

import "time"

// SchemaVersion 은 필드의 의미가 바뀌는 변경에서만 올린다. 필드 추가는 올리지 않는다.
const SchemaVersion = 1

// Report is one node's state at CollectedAt.
type Report struct {
	Schema      int       `json:"schema"`
	CollectedAt time.Time `json:"collectedAt"`
	// Source 는 GPU 정보의 출처: "nvml", "mock"(개발용 가짜 GPU), "none"(NVML 사용 불가).
	Source        string        `json:"source"`
	Host          Host          `json:"host"`
	DriverVersion string        `json:"driverVersion,omitempty"`
	GPUs          []GPU         `json:"gpus"`
	PCIDevices    []PCIDevice   `json:"pciDevices"`
	MigProfiles   []MigProfile  `json:"migProfiles"`
	MigInstances  []MigInstance `json:"migInstances"`
	Mdevs         []Mdev        `json:"mdevs"`
	// Warnings 는 일부 항목을 읽지 못한 사유. 비어 있지 않아도 나머지 값은 유효하다.
	Warnings []string `json:"warnings"`
}

type Host struct {
	Hostname string `json:"hostname"`
	OS       string `json:"os,omitempty"`
	Kernel   string `json:"kernel,omitempty"`
	Arch     string `json:"arch"`
}

// GPU is a physical GPU visible to the NVIDIA driver.
// vfio-pci 에 바인딩된 Passthrough GPU 는 여기에 없고 PCIDevices 에만 있다.
type GPU struct {
	Index         int    `json:"index"`
	Name          string `json:"name"`
	UUID          string `json:"uuid"`
	Serial        string `json:"serial,omitempty"`
	PCIBusID      string `json:"pciBusId"`
	VendorID      string `json:"vendorId"`
	ProductID     string `json:"productId"`
	MemTotalBytes uint64 `json:"memTotalBytes"`
	MemUsedBytes  uint64 `json:"memUsedBytes"`
	MigCapable    bool   `json:"migCapable"`
	MigEnabled    bool   `json:"migEnabled"`
	MigPending    bool   `json:"migPending"`
	MigDevices    int    `json:"migDevices"`
	// 아래 값은 드라이버가 지원하지 않으면 생략된다.
	TemperatureC   *int     `json:"temperatureC,omitempty"`
	UtilizationPct *int     `json:"utilizationPct,omitempty"`
	PowerWatts     *float64 `json:"powerWatts,omitempty"`
}

// PCIDevice is an NVIDIA display device found in sysfs, whatever driver it is bound to.
type PCIDevice struct {
	Address    string `json:"address"` // 예: 0000:3b:00.0
	VendorID   string `json:"vendorId"`
	ProductID  string `json:"productId"`
	Class      string `json:"class"`                // 예: 0302
	Driver     string `json:"driver,omitempty"`     // nvidia, vfio-pci, nouveau. 비어 있으면 미바인딩
	IOMMUGroup string `json:"iommuGroup,omitempty"` // 비어 있으면 IOMMU 꺼짐
	NUMANode   *int   `json:"numaNode,omitempty"`
}

type MigProfile struct {
	GPU      int    `json:"gpu"`
	Name     string `json:"name"`
	ID       string `json:"id"`
	Free     int    `json:"free"`
	Total    int    `json:"total"`
	Slices   int    `json:"slices"`
	MemoryMB uint64 `json:"memoryMB"`
}

type MigInstance struct {
	GPU       int    `json:"gpu"`
	GI        string `json:"gi"`
	CI        string `json:"ci,omitempty"` // CI 가 없는 GI 는 생략
	Profile   string `json:"profile"`
	Placement string `json:"placement"` // "시작:크기"
}

type Mdev struct {
	UUID  string `json:"uuid"`
	PCI   string `json:"pci"`
	VM    string `json:"vm,omitempty"`
	InUse bool   `json:"inUse"`
}
