import type { StatusKind } from "@/components";

export type Device = {
  host: string;
  gpu: string;
  model: string;
  pci: string;
  product: string;
  driver: "vfio-pci" | "nvidia";
  iommu: string;
  alone: boolean;
  vm?: string;
  state: [StatusKind, string];
};

// Passthrough GPU 는 vfio-pci 에 묶인 동안 NVML 에 보이지 않는다. 이 목록은 sysfs 와 libvirt hostdev 에서 만든다.
export const devices: Device[] = [
  {
    host: "gpu-node-11",
    gpu: "GPU 0",
    model: "H200 141GB",
    pci: "0000:18:00.0",
    product: "10de:2335",
    driver: "vfio-pci",
    iommu: "41",
    alone: true,
    vm: "hpc-sim-01",
    state: ["ok", "VM 사용 중"],
  },
  {
    host: "gpu-node-11",
    gpu: "GPU 1",
    model: "H200 141GB",
    pci: "0000:3b:00.0",
    product: "10de:2335",
    driver: "vfio-pci",
    iommu: "57",
    alone: true,
    vm: "hpc-sim-01",
    state: ["ok", "VM 사용 중"],
  },
  {
    host: "gpu-node-11",
    gpu: "GPU 2",
    model: "H200 141GB",
    pci: "0000:5e:00.0",
    product: "10de:2335",
    driver: "vfio-pci",
    iommu: "73",
    alone: true,
    vm: "train-llm-07",
    state: ["ok", "VM 사용 중"],
  },
  {
    host: "gpu-node-11",
    gpu: "GPU 3",
    model: "H200 141GB",
    pci: "0000:86:00.0",
    product: "10de:2335",
    driver: "vfio-pci",
    iommu: "92",
    alone: true,
    state: ["info", "가용"],
  },
  {
    host: "gpu-node-12",
    gpu: "GPU 0",
    model: "H200 141GB",
    pci: "0000:18:00.0",
    product: "10de:2335",
    driver: "vfio-pci",
    iommu: "41",
    alone: true,
    vm: "render-02",
    state: ["ok", "VM 사용 중"],
  },
  {
    host: "gpu-node-12",
    gpu: "GPU 1",
    model: "H200 141GB",
    pci: "0000:3b:00.0",
    product: "10de:2335",
    driver: "nvidia",
    iommu: "57",
    alone: true,
    state: ["warn", "vfio-pci 미바인딩"],
  },
  {
    host: "gpu-node-12",
    gpu: "GPU 2",
    model: "H200 141GB",
    pci: "0000:5e:00.0",
    product: "10de:2335",
    driver: "vfio-pci",
    iommu: "73",
    alone: false,
    state: ["bad", "IOMMU 그룹 공유"],
  },
  {
    host: "gpu-node-12",
    gpu: "GPU 3",
    model: "H200 141GB",
    pci: "0000:86:00.0",
    product: "10de:2335",
    driver: "vfio-pci",
    iommu: "92",
    alone: true,
    state: ["info", "가용"],
  },
];
