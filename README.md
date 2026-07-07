# GPU Manager
OpenStack GPU 호스트 운영을 위한 TUI 관리 도구입니다.

## 배경
OpenStack 환경에서 GPU를 VM에 할당하는 방식은 Passthrough와 MIG(mdev) 두 가지입니다.
MIG 방식에서는 VM이 삭제된 후에도 mdev 장치가 sysfs에 남는 orphan(ghost) 문제가 발생하며,
이를 수동으로 찾고 정리하는 과정이 번거로워 직접 툴을 만들었습니다.

## 운영 플로우
MIG 프로파일 조회
→ GI/CI 생성
→ mdev로 VM에 할당
→ VM 삭제 후 orphan 발생
→ orphan 탐지
→ mdevctl stop으로 정리

## 주요 기능

- **GPU 할당 방식별 설정 가이드** — Passthrough / MIG (mdev / DeviceSpec) Control 노드, Compute 노드, Flavor metadata 설정
- **mdev orphan 탐지** — sysfs에서 ghost mdev UUID 스캔
- **ghost mdev cleanup 명령 생성** — `mdevctl stop` 명령 생성
- **OpenStack VM ↔ libvirt VM 매핑** — mdev와 OpenStack 인스턴스 연결
- **VM별 GPU 사용 여부 확인** — 어떤 VM이 어떤 GPU를 쓰는지 한눈에
- **MIG 프로파일 목록 조회 → GI/CI 생성/삭제** — 인터랙티브 UI
- **nvidia-smi 기본/상세 조회**


## 환경

- OS: Ubuntu 22.04
- GPU: NVIDIA (MIG / Passthrough)
- 인프라: OpenStack (Nova, libvirt)
- 언어: Go (단일 바이너리 빌드, 의존성 없이 배포 가능)

## 테스트 완료 환경

- NVIDIA A100
- NVIDIA H100
- NVIDIA B300

## 빌드

대상 GPU 서버는 Linux(x86_64 또는 arm64)입니다. macOS 등 다른 OS에서 빌드할 경우
크로스 컴파일이 필요합니다.

```bash
# x86_64 Linux 서버
GOOS=linux GOARCH=amd64 go build -o gpu-manager

# ARM Linux 서버
GOOS=linux GOARCH=arm64 go build -o gpu-manager
```

서버 아키텍처는 `uname -m`으로 확인할 수 있습니다 (`x86_64` → amd64, `aarch64` → arm64).
빌드 후 `file gpu-manager`로 `ELF 64-bit ... executable`이 출력되는지 확인하세요.
`Mach-O`가 나오면 macOS용 바이너리이므로 Linux에서 실행되지 않습니다.

## 사용법

```bash
scp gpu-manager root@<host>:/path/to/gpu-manager/
ssh root@<host> 'chmod +x /path/to/gpu-manager/gpu-manager'
./gpu-manager
```

OpenStack 연동 기능은 `~/contrabass-openrc` 또는
`GPU_MANAGER_OPENSTACK_OPENRC` 환경변수로 openrc 경로를 지정하세요.
