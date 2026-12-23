# GPU Manager

OpenStack GPU 호스트 운영을 위한 TUI 관리 도구입니다.

## 배경

OpenStack 환경에서 GPU를 VM에 할당하는 방식은 Passthrough와 MIG(mdev) 두 가지입니다.
MIG 방식에서는 VM이 삭제된 후에도 mdev 장치가 sysfs에 남는 orphan(ghost) 문제가 발생하며,
이를 수동으로 찾고 정리하는 과정이 번거로워 직접 툴을 만들었습니다.

수동으로 할 때는 `ps`로 qemu 프로세스를 찾고, `virsh dumpxml`로 VM별 mdev 매핑을 대조하고,
정리 명령어를 다시 손으로 조합해야 했습니다. gpu-manager는 이 과정을 스캔 → 판단 →
명령어 생성까지 자동화하되, **실제 삭제/정리는 항상 명령어를 먼저 보여주고 Enter로
확인받은 뒤 실행**합니다. 되돌리기 어려운 작업이라 자동 실행보다 사용자가 마지막으로
판단하도록 의도적으로 설계했습니다.

## 운영 플로우

```
MIG 프로파일 조회
  → GI/CI 생성
  → mdev로 VM에 할당
  → VM 삭제 후 orphan 발생
  → orphan 탐지
  → mdevctl stop으로 정리
```

## 스크린샷

### mdev orphan 탐지

sysfs의 mdev ↔ VM 매핑을 스캔해 더 이상 어떤 VM에도 연결되지 않은 mdev를 GHOST로
표시하고, PCI 주소와 함께 정리용 `mdevctl stop` 명령어를 그대로 생성해줍니다.

![mdev orphan 탐지](docs/screenshots/mdev-orphan.png)

### MIG 프로파일 생성

1. 생성 가능한 프로파일 목록(GPU별)에서 선택
2. 실행할 작업(선택한 GPU에 GI 생성 → 기본 CI 생성)을 보여주고 Enter로 확인
3. 생성된 GI/CI ID와 현재 MIG 인스턴스 현황을 바로 확인

조회·생성·삭제는 NVML(`libnvidia-ml.so.1`)을 직접 호출합니다. NVML을 쓸 수 없는 환경에서는
기존 `nvidia-smi` 실행 방식(`nvidia-smi mig -cgi ... -C`, `-dci` / `-dgi`)으로 자동 대체됩니다.
아래 스크린샷은 `nvidia-smi` 방식 화면입니다.

| 1. 프로파일 선택 | 2. 생성 확인 | 3. 생성 결과 |
|---|---|---|
| ![프로파일 선택](docs/screenshots/mig-create-1-select.png) | ![생성 확인](docs/screenshots/mig-create-2-confirm.png) | ![생성 결과](docs/screenshots/mig-create-3-result.png) |

### MIG 프로파일 삭제

1. 현재 MIG 인스턴스 현황을 보여준 뒤 삭제할 슬라이스를 GPU·GI·CI·프로파일 단위로 선택
2. 실행할 작업(CI 삭제 → 남은 CI가 없으면 GI 삭제)을 보여주고 Enter로 최종 확인 후 실행

| 1. 슬라이스 선택 | 2. 삭제 명령어 확인 |
|---|---|
| ![슬라이스 선택](docs/screenshots/mig-delete-1-select.png) | ![삭제 확인](docs/screenshots/mig-delete-2-confirm.png) |

## 메뉴 구조

```
gpu-manager
├── Passthrough
│   ├── whiteList
│   │   ├── nvidia-smi
│   │   └── flavor metadata, nova.conf 설정 가이드
│   └── deviceSpec
│       ├── nvidia-smi
│       └── flavor metadata, nova.conf 설정 가이드
├── MIG
│   ├── mdev
│   │   ├── ci, gi 생성
│   │   ├── ci, gi 삭제
│   │   ├── mdev 자원 사용 현황
│   │   ├── mdev 자원 사용 현황 (OpenStack)
│   │   ├── OpenStack 서버 목록 (GPU 사용 여부)
│   │   ├── mdev 자원 해제
│   │   ├── MIG 프로파일 목록
│   │   ├── nvidia-smi -L
│   │   └── flavor metadata, nova.conf 설정 가이드
│   └── deviceSpec
│       ├── MIG 프로파일 목록
│       ├── nvidia-smi -L
│       └── flavor metadata, nova.conf 설정 가이드
└── ALL
    └── VM이 사용하고 있는 GPU 검색
```

`↑`/`↓`로 이동, `Enter`로 선택, `q`로 이전 메뉴, `Esc`로 종료합니다.

## 주요 기능

- **GPU 할당 방식별 설정 가이드** — Passthrough / MIG (mdev / DeviceSpec) Control 노드, Compute 노드, Flavor metadata 설정
- **mdev orphan 탐지** — sysfs에서 ghost mdev UUID 스캔
- **ghost mdev cleanup 명령 생성** — `mdevctl stop` 명령 생성, Enter로 확인 후 실행
- **OpenStack VM ↔ libvirt VM 매핑** — mdev와 OpenStack 인스턴스 연결
- **VM별 GPU 사용 여부 확인** — 어떤 VM이 어떤 GPU를 쓰는지 한눈에
- **MIG 프로파일 목록 조회 → GI/CI 생성/삭제** — NVML 사용, 인터랙티브 UI, 실행 전 작업 내용 확인
- **nvidia-smi 기본/상세 조회**

## 요구사항

대상 호스트에 아래 명령어가 설치되어 있어야 합니다.

| 명령어 | 용도 |
|---|---|
| NVIDIA 드라이버 (`libnvidia-ml.so.1`) | NVML로 MIG 프로파일 조회, GI/CI 생성·삭제 |
| `nvidia-smi` | GPU 상태 조회, NVML을 쓸 수 없을 때 MIG 조회·생성·삭제 대체 수단 |
| `mdevctl` | ghost mdev 정리 |
| `virsh` (libvirt) | mdev ↔ VM 매핑 확인 |
| `openstack` CLI | OpenStack 연동 기능(서버 목록, VM 검색 등) 사용 시 |

`nvidia-smi mig`(GI/CI 생성·삭제), `mdevctl`, `virsh` 명령은 보통 root 권한이 있어야
실행되므로, gpu-manager는 root로 실행하는 것을 전제로 합니다.

## 환경

- OS: Ubuntu 22.04
- GPU: NVIDIA (MIG / Passthrough)
- 인프라: OpenStack (Nova, libvirt)
- 언어: Go (단일 바이너리 배포, 실행 시 NVIDIA 드라이버의 `libnvidia-ml.so.1` 사용)

## 테스트 완료 환경

- NVIDIA A100
- NVIDIA H100
- NVIDIA B300

## 빌드

빌드 환경에는 Go 1.26.1 이상과 C 컴파일러(gcc)가 필요합니다 (`go.mod` 기준).
NVML 바인딩(go-nvml)이 cgo를 사용하므로 `GOOS=linux go build` 방식의 크로스 컴파일은 되지 않습니다.
빌드 시 NVIDIA 드라이버는 필요 없고(실행 시 `libnvidia-ml.so.1`을 로드), go-nvml에서 나오는
`deprecated` 경고는 무시해도 됩니다.

```bash
# GPU 서버(Linux)에서 직접 빌드
go build -o gpu-manager

# macOS 등 다른 OS에서 Docker로 빌드 (x86_64 서버용, ARM 서버는 linux/arm64)
docker run --rm --platform linux/amd64 -v "$PWD":/src -w /src golang:1.26 \
  go build -buildvcs=false -o gpu-manager
```

Docker로 빌드한 바이너리는 glibc 2.34 이상(Ubuntu 22.04, RHEL 9 이상)에서 실행됩니다.
그보다 오래된 OS의 서버는 해당 서버에서 직접 빌드하세요.

서버 아키텍처는 `uname -m`으로 확인할 수 있습니다 (`x86_64` → amd64, `aarch64` → arm64).
빌드 후 `file gpu-manager`로 `ELF 64-bit ... executable`이 출력되는지 확인하세요.
`Mach-O`가 나오면 macOS용 바이너리이므로 Linux에서 실행되지 않습니다.

## 사용법

```bash
scp gpu-manager root@<host>:/path/to/gpu-manager/
ssh root@<host> 'chmod +x /path/to/gpu-manager/gpu-manager'
./gpu-manager
```

실행하면 `Passthrough` / `MIG` / `ALL` 세 메뉴가 나타납니다. 위 [메뉴 구조](#메뉴-구조)를
참고해 원하는 기능으로 이동하세요.

**mdev orphan 정리 예시**

1. `MIG > mdev > mdev 자원 해제` 선택
2. 스캔 결과와 GHOST로 표시된 mdev 목록, 생성된 `mdevctl stop` 명령어 확인
3. `Enter`로 실행, `q`로 취소

**MIG 프로파일 생성 예시**

1. `MIG > mdev > ci, gi 생성` 선택
2. 생성 가능한 프로파일(여유 슬롯이 있는 항목)을 `↑`/`↓`로 선택 후 `Enter`
3. 실행될 작업을 확인하고 `Enter`로 최종 실행

**MIG 프로파일 삭제 예시**

1. `MIG > mdev > ci, gi 삭제` 선택
2. GI/CI/프로파일 목록에서 삭제할 슬라이스를 `↑`/`↓`로 선택 후 `Enter`
3. 실행될 삭제 작업을 확인하고 `Enter`로 최종 실행

**OpenStack 연동 기능**

`mdev 자원 사용 현황 (OpenStack)`, `OpenStack 서버 목록 (GPU 사용 여부)`,
`VM이 사용하고 있는 GPU 검색` 기능은 `openstack` CLI를 사용합니다.
`~/contrabass-openrc` 파일이 있으면 자동으로 source 하며, 다른 경로를 쓰려면
`GPU_MANAGER_OPENSTACK_OPENRC` 환경변수로 openrc 절대경로를 지정하세요.

```bash
export GPU_MANAGER_OPENSTACK_OPENRC=/절대/경로/openrc
```

## 라이선스

별도 명시된 라이선스가 없는 사적 저작물(All rights reserved)입니다.
소스 열람은 가능하나, 저작권자의 명시적 허가 없이 복제·수정·재배포·상업적 이용을 할 수 없습니다.

## 웹 화면 (web/)

다중 Host 관리용 웹 화면의 목업입니다. React + TypeScript + Vite로 만든 정적 SPA이며, 지금은 예시 데이터로만 동작합니다.

```bash
cd web
npm install
npm run dev      # http://localhost:5173
npm run build    # 결과물: web/dist
```

- 화면 23장은 `web/src/pages`에 있고, 대부분 값이 코드에 직접 들어 있는 목업입니다.
- `노드 접속` 화면만 API 계층(`web/src/api`)과 목업 응답(`web/src/mocks`)을 거칩니다. 다른 화면을 실제 데이터로 바꿀 때 이 구조를 따릅니다.
- `VITE_API_MOCK=false npm run dev`로 실행하면 `/api` 요청을 `localhost:8080`으로 넘깁니다. 서버는 아직 없습니다.
