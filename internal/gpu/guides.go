package gpu

import "strings"

// PassthroughWhitelistGuide returns configuration guide for Passthrough whiteList mode
func PassthroughWhitelistGuide() string {
	var b strings.Builder
	b.WriteString("====================================================\n")
	b.WriteString("🔧 Passthrough (whiteList) 설정 가이드\n")
	b.WriteString("====================================================\n\n")

	b.WriteString("1. Control 노드 설정\n")
	b.WriteString("────────────────────────────────────────\n\n")
	b.WriteString("[pci]\n")
	b.WriteString("alias = {\"device_type\":\"type-PF\",\"vendor_id\":\"10de\",\"product_id\":\"27b8\",\"name\":\"CUSTOM_PGPU_H100L_94GB\"}\n\n")

	b.WriteString("2. Compute 노드 설정\n")
	b.WriteString("────────────────────────────────────────\n\n")
	b.WriteString("[pci]\n")
	b.WriteString("passthrough_whitelist = [{\"vendor_id\":\"10de\",\"product_id\":\"27b8\"}]\n\n")

	b.WriteString("3. Flavor 설정\n")
	b.WriteString("────────────────────────────────────────\n\n")
	b.WriteString("[flavor]\n")
	b.WriteString("\"pci_passthrough:alias\"=\"CUSTOM_PGPU_H100L_94GB:1\"\n\n")

	return b.String()
}

// PassthroughDeviceSpecGuide returns configuration guide for Passthrough deviceSpec mode
func PassthroughDeviceSpecGuide() string {
	var b strings.Builder
	b.WriteString("====================================================\n")
	b.WriteString("🔧 Passthrough (DeviceSpec) 설정 가이드\n")
	b.WriteString("====================================================\n\n")

	b.WriteString("1. Control 노드 설정\n")
	b.WriteString("────────────────────────────────────────\n\n")
	b.WriteString("[pci]\n")
	b.WriteString("alias = {\"device_type\":\"type-PF\",\"resource_class\":\"CUSTOM_PGPU_H100L_94GB\"}\n\n")

	b.WriteString("2. Compute 노드 설정\n")
	b.WriteString("────────────────────────────────────────\n\n")
	b.WriteString("[pci]\n")
	b.WriteString("device_spec = [{\"address\":\"0000:c9:00.0\",\"vendor_id\":\"10de\",\"product_id\":\"2321\",\"resource_class\":\"CUSTOM_PGPU_H100L_94GB\",\"managed\":\"yes\"}]\n\n")

	b.WriteString("3. Flavor 설정\n")
	b.WriteString("────────────────────────────────────────\n\n")
	b.WriteString("[flavor]\n")
	b.WriteString("\"pci_passthrough:alias\"=\"CUSTOM_PGPU_H100L_94GB:1\"\n\n")

	return b.String()
}

// MigMdevGuide returns configuration guide for MIG mdev mode
func MigMdevGuide() string {
	var b strings.Builder
	b.WriteString("====================================================\n")
	b.WriteString("🔧 MIG (mdev) 설정 가이드\n")
	b.WriteString("====================================================\n\n")

	b.WriteString("1. Control 노드 설정\n")
	b.WriteString("────────────────────────────────────────\n\n")
	b.WriteString("설정 없음\n\n")

	b.WriteString("2. Compute 노드 설정\n")
	b.WriteString("────────────────────────────────────────\n\n")
	b.WriteString("[devices]\n")
	b.WriteString("enabled_mdev_types = nvidia-1053, nvidia-474\n\n")
	b.WriteString("[mdev_nvidia-474]\n")
	b.WriteString("device_addresses = 0000:f3:00.5\n")
	b.WriteString("mdev_class=CUSTOM_VGPU_MIG_H100L_94GB_1G_5GB\n\n")
	b.WriteString("[mdev_nvidia-1053]\n")
	b.WriteString("device_addresses = 0000:2b:00.4\n")
	b.WriteString("mdev_class=CUSTOM_VGPU_MIG_H100L_94GB_2G_10GB\n\n")

	b.WriteString("3. Flavor 설정\n")
	b.WriteString("────────────────────────────────────────\n\n")
	b.WriteString("[mdev]\n")
	b.WriteString("\"resources:CUSTOM_VGPU_MIG_H100L_94GB_1G_5GB\"=\"1\"\n\n")

	return b.String()
}

// MigDeviceSpecGuide returns configuration guide for MIG deviceSpec mode
func MigDeviceSpecGuide() string {
	var b strings.Builder
	b.WriteString("====================================================\n")
	b.WriteString("🔧 MIG (DeviceSpec) 설정 가이드\n")
	b.WriteString("====================================================\n\n")

	b.WriteString("1. Control 노드 설정\n")
	b.WriteString("────────────────────────────────────────\n\n")
	b.WriteString("[pci]\n")
	b.WriteString("alias = {\"device_type\":\"type-VF\",\"resource_class\":\"CUSTOM_VGPU_MIG_H100L_94GB_1G_12GB\",\"name\":\"CUSTOM_VGPU_MIG_H100L_94G_1G_12GB\"}\n\n")

	b.WriteString("2. Compute 노드 설정\n")
	b.WriteString("────────────────────────────────────────\n\n")
	b.WriteString("[pci]\n")
	b.WriteString("device_spec = [{\"vendor_id\":\"10de\",\"product_id\":\"2321\",\"address\":\"0000:62:00.2\",\"resource_class\":\"CUSTOM_VGPU_MIG_H100L_94GB_1G_12GB\",\"managed\":\"no\"}]\n\n")

	b.WriteString("3. Flavor 설정\n")
	b.WriteString("────────────────────────────────────────\n\n")
	b.WriteString("[Device Spec]\n")
	b.WriteString("\"pci_passthrough:alias\"=\"CUSTOM_VGPU_MIG_H100L_94GB_1G_12GB:1\"\n\n")

	return b.String()
}
