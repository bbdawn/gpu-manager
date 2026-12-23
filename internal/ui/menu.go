package ui

import (
	"strconv"
	"strings"

	"gpu-manager/internal/gpu"

	tea "github.com/charmbracelet/bubbletea"
	"github.com/charmbracelet/lipgloss"
)

// resultMsg is sent when any command (mdev scan, nvidia-smi, etc.) finishes.
type resultMsg string

// migLgipMsg is sent when the MIG profile list is ready (for ci/gi 생성 화면).
type migLgipMsg gpu.MigProfileList

// migDelPreviewMsg: 삭제 화면용 MIG 인스턴스 목록 (NVML, 실패 시 nvidia-smi + -L).
type migDelPreviewMsg gpu.MigInstanceList

// mdevReleasePreviewMsg is sent when MDEV scan is ready for 자원 해제 확인.
type mdevReleasePreviewMsg struct {
	Output string
	Ghosts []string
}

type model struct {
	menuStack       []string
	cursor          int
	viewState       string // "menu", "result", "mig_create", "mig_del_ci", "mdev_release_confirm", "vm_search_input"
	resultOutput    string
	migCreateLgip   string
	migCreateInput  string
	migDelSmi       string // nvidia-smi (MIG devices 테이블)
	migDelSmiL      string // nvidia-smi -L (프로파일명)
	migDelGiInput   string
	migDelCiInput   string
	migDelKind      string
	migDelRows      []gpu.MigSliceRow // 테이블 행 + 프로파일 (GI·CI 동시 선택)
	migDelRowCursor int
	confirmMdevPreview  string   // mdev 자원 해제 확인 화면 텍스트
	confirmMdevGhosts   []string // 실행할 ghost UUID 목록
	migCreateConfirmShown bool   // 입력 완료 후 "다음 명령을 실행합니다" 표시 여부
	migDelConfirmShown   bool   // GI/CI 입력 완료 후 "다음 명령을 실행합니다" 표시 여부
	migCreateProfiles    []gpu.MigProfile // lgip에서 파싱한 생성 가능 프로파일
	migCreateProfileCursor int
	vmSearchQuery        string // VM 검색 입력
	migCreateSource      string // 프로파일 목록 출처: "nvml" 또는 "nvidia-smi"
	migCreateSel         gpu.MigProfile
	migDelSource         string // 삭제 목록 출처: "nvml" 또는 "nvidia-smi"
	migDelSel            gpu.MigSliceRow
}

func initialModel() model {
	return model{
		menuStack:      []string{"main"},
		cursor:         0,
		viewState:      "menu",
		resultOutput:   "",
		migCreateLgip:  "",
		migCreateInput: "",
		migDelSmi:      "",
		migDelSmiL:     "",
		migDelGiInput:  "",
		migDelCiInput:  "",
		migDelKind:     "",
		migDelRows:     nil,
		migDelRowCursor: 0,
		confirmMdevPreview: "",
		confirmMdevGhosts:  nil,
		migCreateConfirmShown: false,
		migDelConfirmShown:   false,
		migCreateProfiles:    nil,
		migCreateProfileCursor: 0,
	}
}

func getChoices(menu string) []string {
	switch menu {
	case "main":
		return []string{"Passthrough", "MIG", "ALL"}
	case "passthrough":
		return []string{"whiteList", "deviceSpec"}
	case "passthrough_whitelist":
		return []string{"nvidia-smi", "flavor metadata, nova.conf 설정 가이드"}
	case "passthrough_devicespec":
		return []string{"nvidia-smi", "flavor metadata, nova.conf 설정 가이드"}
	case "mig":
		return []string{"mdev", "deviceSpec"}
	case "mig_mdev":
		return []string{"ci, gi 생성", "ci, gi 삭제", "mdev 자원 사용 현황", "mdev 자원 사용 현황 (OpenStack)", "OpenStack 서버 목록 (GPU 사용 여부)", "mdev 자원 해제", "MIG 프로파일 목록", "nvidia-smi -L", "flavor metadata, nova.conf 설정 가이드"}
	case "mig_deviceSpec":
		return []string{"MIG 프로파일 목록", "nvidia-smi -L", "flavor metadata, nova.conf 설정 가이드"}
	case "all":
		return []string{"VM이 사용하고 있는 GPU 검색", "GPU 목록 (NVML)"}
	default:
		return nil
	}
}

func (m model) currentMenu() string {
	if len(m.menuStack) == 0 {
		return "main"
	}
	return m.menuStack[len(m.menuStack)-1]
}

// menuPathDisplayName returns short display name for menu ID (for path like "mig > mdev").
func menuPathDisplayName(menu string) string {
	switch menu {
	case "main":
		return ""
	case "passthrough":
		return "Passthrough"
	case "passthrough_whitelist":
		return "whiteList"
	case "passthrough_devicespec":
		return "deviceSpec"
	case "mig":
		return "mig"
	case "mig_mdev":
		return "mdev"
	case "mig_deviceSpec":
		return "deviceSpec"
	case "all":
		return "ALL"
	default:
		return menu
	}
}

func (m model) menuPathString() string {
	var parts []string
	for _, id := range m.menuStack {
		name := menuPathDisplayName(id)
		if name != "" {
			parts = append(parts, name)
		}
	}
	if len(parts) == 0 {
		return ""
	}
	return strings.Join(parts, " > ")
}

func (m model) choices() []string {
	return getChoices(m.currentMenu())
}

// 터미널 TUI 다크 테마 (네이비 강조)
var (
	themeTitle    = lipgloss.NewStyle().
			Bold(true).
			Foreground(lipgloss.Color("#2C3E50")).
			MarginTop(0).MarginBottom(1).Padding(0, 0)
	themeSection  = lipgloss.NewStyle().Bold(true).Foreground(lipgloss.Color("#2C3E50")) // 섹션 헤더 (=== ... ===)
	themeDim      = lipgloss.NewStyle().Foreground(lipgloss.Color("8"))
	themeAccent   = lipgloss.NewStyle().Foreground(lipgloss.Color("14"))
	themeSelected = lipgloss.NewStyle().Foreground(lipgloss.Color("10")).Bold(true)
	themePrompt   = lipgloss.NewStyle().Foreground(lipgloss.Color("10")) // "다음 명령을 실행합니다" 등
	themeBorder   = lipgloss.Color("8")
	menuBoxStyle  = lipgloss.NewStyle().
			Border(lipgloss.NormalBorder()).
			BorderForeground(themeBorder).
			Padding(1, 2)
)

func renderHeader() string {
	title := themeTitle.Render("  gpu-manager")
	line := themeDim.Render("  ─────────────────────────────")
	return title + "\n" + line + "\n\n"
}

func wrapMenuBox(content string) string {
	return menuBoxStyle.Render(content)
}

// runCmd returns a tea.Cmd that runs fn and sends result as resultMsg.
func runCmd(fn func() string) tea.Cmd {
	return func() tea.Msg {
		return resultMsg(fn())
	}
}

// runMigLgipCmd returns a tea.Cmd that lists MIG profiles (NVML, 실패 시 nvidia-smi) and sends migLgipMsg.
func runMigLgipCmd() tea.Cmd {
	return func() tea.Msg {
		return migLgipMsg(gpu.ListMigProfiles())
	}
}

// runMigCreateCmd runs -cgi <id> -C then nvidia-smi -L and returns combined resultMsg.
func runMigCreateCmd(id string) tea.Cmd {
	return func() tea.Msg {
		cgiOut := gpu.RunNvidiaSmiMigCgi(id)
		lOut := gpu.RunNvidiaSmiL()
		return resultMsg("=== nvidia-smi mig -cgi " + id + " -C ===\n" + cgiOut + "\n\n=== nvidia-smi -L (생성 현황) ===\n" + lOut)
	}
}

// runMigListCmd returns the MIG instance list (NVML, 실패 시 nvidia-smi + -L 파싱).
func runMigListCmd() tea.Cmd {
	return func() tea.Msg {
		return migDelPreviewMsg(gpu.ListMigInstances())
	}
}

// runMigDciThenDgiCmd runs CI 삭제 후 GI 삭제, then nvidia-smi -L. 결과는 명령어 원본 출력 그대로.
func runMigDciThenDgiCmd(giID, ciID string) tea.Cmd {
	return func() tea.Msg {
		dciOut := gpu.RunNvidiaSmiMigDci(giID, ciID)
		dgiOut := gpu.RunNvidiaSmiMigDgi(giID)
		lOut := gpu.RunNvidiaSmiL()
		return resultMsg(dciOut + "\n\n" + dgiOut + "\n\n" + lOut)
	}
}

// runMdevReleasePreviewCmd runs ScanMdev and returns preview for 확인.
func runMdevReleasePreviewCmd() tea.Cmd {
	return func() tea.Msg {
		output, ghosts := gpu.ScanMdev()
		return mdevReleasePreviewMsg{Output: output, Ghosts: ghosts}
	}
}

func (m model) Init() tea.Cmd {
	return nil
}

func (m model) Update(msg tea.Msg) (tea.Model, tea.Cmd) {
	switch msg := msg.(type) {
	case resultMsg:
		m.resultOutput = string(msg)
		m.viewState = "result"
		return m, nil

	case migLgipMsg:
		m.migCreateLgip = msg.Text
		m.migCreateInput = ""
		m.migCreateProfiles = gpu.CreatableProfiles(msg.Profiles)
		m.migCreateProfileCursor = 0
		m.migCreateSource = msg.Source
		m.migCreateConfirmShown = false
		m.viewState = "mig_create"
		return m, nil

	case migDelPreviewMsg:
		m.migDelSmi = msg.Text
		m.migDelSmiL = msg.TextL
		m.migDelSource = msg.Source
		m.migDelGiInput = ""
		m.migDelCiInput = ""
		m.migDelConfirmShown = false
		m.migDelRows = msg.Rows
		m.migDelRowCursor = 0
		m.viewState = "mig_del_ci"
		return m, nil

	case mdevReleasePreviewMsg:
		m.confirmMdevPreview = msg.Output
		m.confirmMdevGhosts = msg.Ghosts
		m.viewState = "mdev_release_confirm"
		return m, nil

	case tea.KeyMsg:
		// VM 검색 입력 화면
		if m.viewState == "vm_search_input" {
			switch msg.Type {
			case tea.KeyEsc:
				return m, tea.Quit
			case tea.KeyBackspace, tea.KeyCtrlH:
				if len(m.vmSearchQuery) > 0 {
					r := []rune(m.vmSearchQuery)
					m.vmSearchQuery = string(r[:len(r)-1])
				}
				return m, nil
			case tea.KeyEnter:
				if len(strings.TrimSpace(m.vmSearchQuery)) == 0 {
					return m, nil
				}
				query := m.vmSearchQuery
				m.viewState = "menu"
				return m, runCmd(func() string { return gpu.SearchVMGPU(query) })
			case tea.KeyRunes, tea.KeySpace:
				// 'q' 단독 입력은 취소로 처리 (다른 글자가 이미 있으면 그냥 입력으로)
				if len(msg.Runes) == 1 && msg.Runes[0] == 'q' && len(m.vmSearchQuery) == 0 {
					m.viewState = "menu"
					m.vmSearchQuery = ""
					return m, nil
				}
				for _, r := range msg.Runes {
					if r >= 32 && r != 127 {
						m.vmSearchQuery += string(r)
					}
				}
				return m, nil
			}
			return m, nil
		}

		if m.viewState == "mig_del_ci" {
			switch msg.String() {
			case "esc":
				return m, tea.Quit
			case "q":
				if m.migDelConfirmShown {
					m.migDelConfirmShown = false
					return m, nil
				}
				m.viewState = "menu"
				m.migDelSmi = ""
				m.migDelSmiL = ""
				m.migDelGiInput = ""
				m.migDelCiInput = ""
				m.migDelConfirmShown = false
				m.migDelRows = nil
				m.migDelRowCursor = 0
				return m, nil
			case "up":
				if m.migDelConfirmShown {
					return m, nil
				}
				if len(m.migDelRows) > 0 && m.migDelRowCursor > 0 {
					m.migDelRowCursor--
				}
				return m, nil
			case "down":
				if m.migDelConfirmShown {
					return m, nil
				}
				if len(m.migDelRows) > 0 && m.migDelRowCursor < len(m.migDelRows)-1 {
					m.migDelRowCursor++
				}
				return m, nil
			case "enter", "ctrl+j", "ctrl+m":
				if m.migDelConfirmShown {
					giID, ciID := m.migDelGiInput, m.migDelCiInput
					sel, source := m.migDelSel, m.migDelSource
					m.migDelSmi = ""
					m.migDelSmiL = ""
					m.migDelGiInput = ""
					m.migDelCiInput = ""
					m.migDelConfirmShown = false
					m.migDelRows = nil
					m.migDelRowCursor = 0
					m.viewState = "menu"
					if source == "nvml" {
						return m, runCmd(func() string { return gpu.DeleteMigInstanceNVML(sel) })
					}
					return m, runMigDciThenDgiCmd(giID, ciID)
				}
				if len(m.migDelRows) == 0 {
					return m, nil
				}
				row := m.migDelRows[m.migDelRowCursor]
				m.migDelSel = row
				m.migDelGiInput = row.GIID
				m.migDelCiInput = row.CIID
				m.migDelConfirmShown = true
				return m, nil
			default:
				return m, nil
			}
		}
		if m.viewState == "mig_create" {
			switch msg.String() {
			case "esc":
				return m, tea.Quit
			case "q":
				if m.migCreateConfirmShown {
					m.migCreateConfirmShown = false
					return m, nil
				}
				m.viewState = "menu"
				m.migCreateLgip = ""
				m.migCreateInput = ""
				m.migCreateProfiles = nil
				m.migCreateProfileCursor = 0
				return m, nil
			case "backspace", "ctrl+h":
				return m, nil
			case "up":
				if m.migCreateConfirmShown {
					return m, nil
				}
				if len(m.migCreateProfiles) > 0 && m.migCreateProfileCursor > 0 {
					m.migCreateProfileCursor--
				}
				return m, nil
			case "down":
				if m.migCreateConfirmShown {
					return m, nil
				}
				if len(m.migCreateProfiles) > 0 && m.migCreateProfileCursor < len(m.migCreateProfiles)-1 {
					m.migCreateProfileCursor++
				}
				return m, nil
			case "enter", "ctrl+j", "ctrl+m":
				if m.migCreateConfirmShown {
					id := m.migCreateInput
					sel, source := m.migCreateSel, m.migCreateSource
					m.migCreateLgip = ""
					m.migCreateInput = ""
					m.migCreateProfiles = nil
					m.migCreateProfileCursor = 0
					m.migCreateConfirmShown = false
					m.viewState = "menu"
					if source == "nvml" {
						return m, runCmd(func() string { return gpu.CreateMigInstanceNVML(sel) })
					}
					return m, runMigCreateCmd(id)
				}
				if len(m.migCreateProfiles) > 0 {
					p := m.migCreateProfiles[m.migCreateProfileCursor]
					m.migCreateSel = p
					m.migCreateInput = p.ID
					m.migCreateConfirmShown = true
					return m, nil
				}
				return m, nil
			default:
				return m, nil
			}
		}
		if m.viewState == "mdev_release_confirm" {
			switch msg.String() {
			case "esc":
				return m, tea.Quit
			case "q":
				m.viewState = "menu"
				m.confirmMdevPreview = ""
				m.confirmMdevGhosts = nil
				return m, nil
			case "enter", "ctrl+j", "ctrl+m":
				if len(m.confirmMdevGhosts) > 0 {
					m.confirmMdevPreview = ""
					m.confirmMdevGhosts = nil
					m.viewState = "menu"
					return m, runCmd(gpu.MdevRelease)
				}
				return m, nil
			}
			return m, nil
		}
		if m.viewState == "result" {
			if msg.String() == "esc" {
				return m, tea.Quit
			}
			if msg.String() == "q" {
				m.viewState = "menu"
				m.resultOutput = ""
			}
			return m, nil
		}

		// Esc: 종료 (어디서나), q: 이전
		if msg.String() == "esc" {
			return m, tea.Quit
		}
		if m.viewState == "menu" && msg.String() == "q" {
			if len(m.menuStack) > 1 {
				m.menuStack = m.menuStack[:len(m.menuStack)-1]
				m.cursor = 0
			}
			return m, nil
		}

		switch msg.String() {
		case "up":
			if m.cursor > 0 {
				m.cursor--
			}
		case "down":
			choices := m.choices()
			if m.cursor < len(choices)-1 {
				m.cursor++
			}
		case "enter", "ctrl+j", "ctrl+m":
			choices := m.choices()
			if m.cursor >= len(choices) {
				return m, nil
			}
			choice := choices[m.cursor]
			menu := m.currentMenu()

			switch menu {
			case "main":
				switch choice {
				case "Passthrough":
					m.menuStack = append(m.menuStack, "passthrough")
					m.cursor = 0
					return m, nil
				case "MIG":
					m.menuStack = append(m.menuStack, "mig")
					m.cursor = 0
					return m, nil
				case "ALL":
					m.menuStack = append(m.menuStack, "all")
					m.cursor = 0
					return m, nil
				}
			case "all":
				switch choice {
				case "VM이 사용하고 있는 GPU 검색":
					m.viewState = "vm_search_input"
					m.vmSearchQuery = ""
					return m, nil
				case "GPU 목록 (NVML)":
					return m, runCmd(gpu.NVMLDeviceList)
				}
			case "passthrough":
				switch choice {
				case "whiteList":
					m.menuStack = append(m.menuStack, "passthrough_whitelist")
					m.cursor = 0
					return m, nil
				case "deviceSpec":
					m.menuStack = append(m.menuStack, "passthrough_devicespec")
					m.cursor = 0
					return m, nil
				}
			case "passthrough_whitelist":
				switch choice {
				case "nvidia-smi":
					return m, runCmd(gpu.RunNvidiaSmi)
				case "flavor metadata, nova.conf 설정 가이드":
					return m, runCmd(gpu.PassthroughWhitelistGuide)
				}
			case "passthrough_devicespec":
				switch choice {
				case "nvidia-smi":
					return m, runCmd(gpu.RunNvidiaSmiQuery)
				case "flavor metadata, nova.conf 설정 가이드":
					return m, runCmd(gpu.PassthroughDeviceSpecGuide)
				}
			case "mig":
				switch choice {
				case "mdev":
					m.menuStack = append(m.menuStack, "mig_mdev")
					m.cursor = 0
					return m, nil
				case "deviceSpec":
					m.menuStack = append(m.menuStack, "mig_deviceSpec")
					m.cursor = 0
					return m, nil
				}
			case "mig_mdev":
				switch choice {
				case "ci, gi 생성":
					return m, runMigLgipCmd()
				case "ci, gi 삭제":
					m.migDelKind = "ci"
					return m, runMigListCmd()
				case "mdev 자원 사용 현황":
					return m, runCmd(func() string { out, _ := gpu.ScanMdev(); return out })
				case "mdev 자원 사용 현황 (OpenStack)":
					return m, runCmd(gpu.ScanMdevWithOpenStack)
				case "OpenStack 서버 목록 (GPU 사용 여부)":
					return m, runCmd(gpu.ServerListWithGPU)
				case "mdev 자원 해제":
					return m, runMdevReleasePreviewCmd()
				case "MIG 프로파일 목록":
					return m, runCmd(func() string { return gpu.ListMigProfiles().Text })
				case "nvidia-smi -L":
					return m, runCmd(gpu.RunNvidiaSmiL)
				case "flavor metadata, nova.conf 설정 가이드":
					return m, runCmd(gpu.MigMdevGuide)
				}
			case "mig_deviceSpec":
				switch choice {
				case "MIG 프로파일 목록":
					return m, runCmd(func() string { return gpu.ListMigProfiles().Text })
				case "nvidia-smi -L":
					return m, runCmd(gpu.RunNvidiaSmiL)
				case "flavor metadata, nova.conf 설정 가이드":
					return m, runCmd(gpu.MigDeviceSpecGuide)
				}
			}
		}
	}

	return m, nil
}

// ciLabel shows "-" for a GPU instance that has no compute instance.
func ciLabel(ciID string) string {
	if ciID == "" {
		return "-"
	}
	return ciID
}

func (m model) View() string {
	if m.viewState == "result" {
		inner := m.resultOutput + "\n\n" + themeDim.Render("(q: 이전 화면으로)")
		return wrapMenuBox(inner)
	}
	if m.viewState == "vm_search_input" {
		s := themeSection.Render("  VM이 사용하고 있는 GPU 검색") + "\n\n"
		s += themeDim.Render("  ────────────────────────────────") + "\n\n"
		s += themePrompt.Render("  검색할 VM 이름 입력 (부분 일치):") + "\n\n"
		s += "  " + m.vmSearchQuery + "_\n\n"
		s += themeDim.Render("  예: my-vm, instance-0000084c, test") + "\n"
		s += themeDim.Render("  Enter: 검색  Backspace: 삭제  q: 취소")
		return wrapMenuBox(s)
	}
	if m.viewState == "mig_create" {
		s := themeSection.Render("  MIG 프로파일") + "\n\n" + m.migCreateLgip + "\n\n"
		if m.migCreateConfirmShown && m.migCreateSource == "nvml" {
			p := m.migCreateSel
			gpuLabel := "GPU " + strconv.Itoa(p.GPU)
			s += "  선택: " + gpuLabel + "  " + p.Name + "  (ID " + p.ID + ")\n\n"
			s += themePrompt.Render("  NVML로 다음 작업을 실행합니다:") + "\n"
			s += "    1. " + gpuLabel + "에 GPU instance 생성 (프로파일 ID " + p.ID + ")\n"
			s += "    2. 생성된 GI에 기본 compute instance 생성 (GI 전체 사용)\n\n"
			s += themeDim.Render("  ("+gpuLabel+"에만 생성합니다. nvidia-smi mig -i "+strconv.Itoa(p.GPU)+" -cgi "+p.ID+" -C 와 같은 결과)") + "\n\n"
			s += themeDim.Render("  Enter: 실행  q: 취소")
		} else if m.migCreateConfirmShown {
			s += "  선택한 프로파일 ID: " + m.migCreateInput + "\n\n"
			s += themePrompt.Render("  다음 명령을 실행합니다:") + "\n"
			s += "    nvidia-smi mig -cgi " + m.migCreateInput + " -C\n\n"
			s += themeDim.Render("  (GPU를 지정하지 않는 명령입니다: MIG가 켜진 모든 GPU에 생성을 시도합니다)") + "\n\n"
			s += themeDim.Render("  Enter: 실행  q: 취소")
		} else if len(m.migCreateProfiles) == 0 {
			s += themeDim.Render("  생성 가능한 프로파일이 없습니다 (Instances Free/Total에서 여유가 있는 항목 없음).") + "\n"
			s += themeDim.Render("  q: 취소")
		} else {
			s += themePrompt.Render("  생성 가능한 프로파일 (↑/↓ 선택, Enter)") + "\n\n"
			for idx, p := range m.migCreateProfiles {
				line := p.Name + "  (ID " + p.ID + ", 여유 " + strconv.Itoa(p.Free) + "/" + strconv.Itoa(p.Total) + ")"
				if p.GPU >= 0 {
					line = "GPU " + strconv.Itoa(p.GPU) + "  " + line
				}
				if m.migCreateProfileCursor == idx {
					s += themeSelected.Render("  > "+line) + "\n"
				} else {
					s += "    " + line + "\n"
				}
			}
			s += "\n" + themeDim.Render("  q: 취소")
		}
		return wrapMenuBox(s)
	}
	if m.viewState == "mig_del_ci" {
		header := "  nvidia-smi (삭제할 CI/GI 확인)"
		if m.migDelSource == "nvml" {
			header = "  삭제할 CI/GI 확인"
		}
		s := themeSection.Render(header) + "\n\n" + m.migDelSmi
		if strings.TrimSpace(m.migDelSmiL) != "" {
			s += "\n\n" + themeSection.Render("  nvidia-smi -L (프로파일)") + "\n" + m.migDelSmiL
		}
		s += "\n\n"
		if m.migDelConfirmShown && m.migDelSource == "nvml" {
			row := m.migDelSel
			gpuLabel := "GPU " + row.GPUID
			s += "  선택: " + gpuLabel + "  GI " + row.GIID + "  CI " + ciLabel(row.CIID) + "  " + row.Profile + "\n\n"
			s += themePrompt.Render("  NVML로 다음 작업을 실행합니다:") + "\n"
			if row.CIID != "" {
				s += "    1. " + gpuLabel + " GI " + row.GIID + "의 CI " + row.CIID + " 삭제\n"
				s += "    2. GI " + row.GIID + "에 남은 CI가 없으면 GI " + row.GIID + " 삭제\n\n"
			} else {
				s += "    1. " + gpuLabel + "의 GI " + row.GIID + " 삭제 (CI 없음)\n\n"
			}
			s += themeDim.Render("  ("+gpuLabel+"에서만 삭제합니다. VM이 사용 중이면 삭제가 거부됩니다)") + "\n\n"
			s += themeDim.Render("  Enter: 실행  q: 취소")
		} else if m.migDelConfirmShown {
			s += "  선택 GI: " + m.migDelGiInput + "  CI: " + m.migDelCiInput + "\n"
			for _, row := range m.migDelRows {
				if row.GIID == m.migDelGiInput && row.CIID == m.migDelCiInput && strings.TrimSpace(row.Profile) != "" {
					s += "  프로파일: " + row.Profile + "\n"
					break
				}
			}
			s += "\n"
			s += themePrompt.Render("  다음 명령을 실행합니다:") + "\n"
			s += "    nvidia-smi mig -dci -gi " + m.migDelGiInput + " -ci " + m.migDelCiInput + "\n"
			s += "    nvidia-smi mig -dgi -gi " + m.migDelGiInput + "\n\n"
			s += themeDim.Render("  Enter: 실행  q: 취소")
		} else if len(m.migDelRows) == 0 {
			s += themeDim.Render("  MIG 슬라이스를 찾을 수 없습니다. 'MIG devices:' 테이블 또는 nvidia-smi -L 출력을 확인하세요.") + "\n"
			s += "\n" + themeDim.Render("  q: 취소")
		} else {
			s += themePrompt.Render("  삭제할 슬라이스 선택 (GI·CI·프로파일, ↑/↓, Enter)") + "\n\n"
			for idx, row := range m.migDelRows {
				prof := row.Profile
				if strings.TrimSpace(prof) == "" {
					prof = "(프로파일명 없음)"
				}
				line := "GI " + row.GIID + "  CI " + ciLabel(row.CIID) + "  " + prof
				if m.migDelSource == "nvml" {
					line = "GPU " + row.GPUID + "  " + line
				}
				if m.migDelRowCursor == idx {
					s += themeSelected.Render("  > "+line) + "\n"
				} else {
					s += "    " + line + "\n"
				}
			}
			s += "\n" + themeDim.Render("  q: 취소")
		}
		return wrapMenuBox(s)
	}
	if m.viewState == "mdev_release_confirm" {
		var inner string
		if len(m.confirmMdevGhosts) == 0 {
			inner = m.confirmMdevPreview + "\n\n" + themeDim.Render("해제할 ghost mdev가 없습니다. q: 이전 화면으로")
		} else {
			inner = m.confirmMdevPreview + "\n\n" + themePrompt.Render("위 명령을 실행하시겠습니까?") + "\n" + themeDim.Render("Enter: 실행  q: 취소")
		}
		return wrapMenuBox(inner)
	}

	choices := m.choices()
	inner := renderHeader()
	if path := m.menuPathString(); path != "" {
		inner += themeDim.Render("  "+path) + "\n\n"
	}
	for i, choice := range choices {
		if m.cursor == i {
			inner += themeSelected.Render("  > "+choice) + "\n"
		} else {
			inner += "    " + choice + "\n"
		}
	}
	inner += "\n" + themeDim.Render("  (↑/↓ 이동, Enter 선택, q: 이전, Esc: 종료)") + "\n"
	return wrapMenuBox(inner)
}
