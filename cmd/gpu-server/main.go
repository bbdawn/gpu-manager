// gpu-server 는 여러 GPU 노드의 상태를 모아 웹 화면과 API 로 보여준다.
//
// 지금은 조회만 한다. 로그인이 없으므로 이 장비(loopback)에서만 접속을 받는다.
package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"io/fs"
	"log/slog"
	"net"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"syscall"
	"time"

	"gpu-manager/internal/server/api"
	"gpu-manager/internal/server/remote"
	"gpu-manager/internal/server/store"
	"gpu-manager/web"
)

var version = "dev"

func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, "gpu-server:", err)
		os.Exit(1)
	}
}

func run() error {
	addr := flag.String("addr", "127.0.0.1:8080", "접속을 받을 주소. 로그인이 생기기 전까지는 loopback 만 허용한다")
	dbPath := flag.String("db", "", "SQLite 파일 경로 (기본: 사용자 설정 디렉터리의 gpu-manager/gpu-server.db)")
	webDir := flag.String("web-dir", "", "화면 파일 디렉터리(web/dist). 비우면 바이너리에 내장된 화면을 쓴다")
	interval := flag.Duration("interval", time.Minute, "노드를 다시 수집하는 주기")
	timeout := flag.Duration("collect-timeout", 30*time.Second, "노드 하나를 수집하는 제한 시간")
	flag.Parse()
	if flag.NArg() > 0 {
		return fmt.Errorf("알 수 없는 인자: %s", flag.Arg(0))
	}
	if *interval < 5*time.Second {
		return errors.New("-interval 은 5초 이상이어야 합니다")
	}

	host, _, err := net.SplitHostPort(*addr)
	if err != nil {
		return fmt.Errorf("-addr 형식이 잘못되었습니다: %w", err)
	}
	if ip := net.ParseIP(host); host != "localhost" && (ip == nil || !ip.IsLoopback()) {
		return fmt.Errorf("-addr %s: 아직 로그인이 없어 127.0.0.1 또는 localhost 에서만 접속을 받습니다", *addr)
	}

	if *dbPath == "" {
		dir, err := os.UserConfigDir()
		if err != nil {
			return fmt.Errorf("설정 디렉터리를 찾지 못했습니다. -db 로 경로를 지정하세요: %w", err)
		}
		*dbPath = filepath.Join(dir, "gpu-manager", "gpu-server.db")
	}
	if err := os.MkdirAll(filepath.Dir(*dbPath), 0o700); err != nil {
		return err
	}
	st, err := store.Open(*dbPath)
	if err != nil {
		return err
	}
	defer st.Close()

	var ui fs.FS = web.Dist()
	if *webDir != "" {
		if _, err := os.Stat(filepath.Join(*webDir, "index.html")); err != nil {
			return fmt.Errorf("-web-dir %s 에 index.html 이 없습니다. web/ 에서 npm run build:server 를 먼저 실행하세요", *webDir)
		}
		ui = os.DirFS(*webDir)
	}

	log := slog.New(slog.NewTextHandler(os.Stderr, nil))
	srv := &api.Server{
		Store:          st,
		Collector:      remote.Runner{},
		Log:            log,
		CollectTimeout: *timeout,
		SlowAfter:      5 * time.Second,
		Version:        version,
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	go srv.Run(ctx, *interval)

	httpSrv := &http.Server{Addr: *addr, Handler: srv.Handler(ui), ReadHeaderTimeout: 10 * time.Second}
	ln, err := net.Listen("tcp", *addr)
	if err != nil {
		return err
	}
	log.Info("gpu-server 시작", "url", "http://"+ln.Addr().String(), "db", *dbPath, "ui", ui != nil, "interval", interval.String())

	done := make(chan error, 1)
	go func() { done <- httpSrv.Serve(ln) }()
	select {
	case err := <-done:
		return err
	case <-ctx.Done():
	}
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	return httpSrv.Shutdown(shutdownCtx)
}
