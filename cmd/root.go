package cmd

import (
	"encoding/json"
	"fmt"
	"os"

	"gpu-manager/internal/gpu"
	"gpu-manager/internal/ui"
)

const usage = `사용법:
  gpu-manager                  대화형 화면(TUI)을 연다
  gpu-manager json inventory   이 노드의 GPU 상태를 JSON 으로 출력한다 (조회만, gpu-server 가 호출)
`

func Execute() {
	args := os.Args[1:]
	switch {
	case len(args) == 0:
		ui.StartApp()
	case len(args) == 2 && args[0] == "json" && args[1] == "inventory":
		enc := json.NewEncoder(os.Stdout)
		enc.SetEscapeHTML(false)
		if err := enc.Encode(gpu.CollectInventory()); err != nil {
			fmt.Fprintln(os.Stderr, "JSON 출력 실패:", err)
			os.Exit(1)
		}
	case len(args) == 1 && (args[0] == "help" || args[0] == "-h" || args[0] == "--help"):
		fmt.Print(usage)
	default:
		fmt.Fprint(os.Stderr, usage)
		os.Exit(2)
	}
}
