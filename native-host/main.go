// aral-vpn-host is the small native-messaging helper for the Aral VPN browser
// extension. It owns the sing-box process and nothing else:
//
//   - receives a ready-made sing-box config from the extension
//   - validates it with "sing-box check" before running it
//   - starts the core, waits until the local port actually accepts connections
//   - runs throwaway cores on free ports for latency probes
//   - stops the core when the browser closes the port (stdin EOF)
//
// Protocol: Chrome native messaging — a 4-byte little-endian length followed by
// UTF-8 JSON, on stdin/stdout. Standard library only, so it builds offline.
package main

import (
	"bufio"
	"bytes"
	"context"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"
)

const (
	probeURL        = "https://www.gstatic.com/generate_204"
	probeTimeout    = 15 * time.Second
	startupTimeout  = 12 * time.Second
	shutdownTimeout = 3 * time.Second
)

type request struct {
	Action string          `json:"action"`
	Config json.RawMessage `json:"config,omitempty"`
}

type response struct {
	OK          bool   `json:"ok"`
	Status      string `json:"status,omitempty"`
	Error       string `json:"error,omitempty"`
	LatencyMs   int64  `json:"latency_ms,omitempty"`
	CoreVersion string `json:"core_version,omitempty"`
	Port        int    `json:"port,omitempty"`
}

type host struct {
	dir      string
	corePath string
	cfgPath  string
	logPath  string

	mu   sync.Mutex
	proc *exec.Cmd
	done chan struct{}
	port int

	versionOnce sync.Once
	version     string
}

var writeMu sync.Mutex

func main() {
	exe, err := os.Executable()
	if err != nil {
		os.Exit(1)
	}
	h := &host{dir: filepath.Dir(exe)}
	h.corePath = findCore(h.dir)
	h.cfgPath = filepath.Join(h.dir, "active-config.json")
	h.logPath = filepath.Join(h.dir, "core.log")

	reader := bufio.NewReaderSize(os.Stdin, 4<<20)
	for {
		raw, err := readMessage(reader)
		if err != nil {
			h.stop()
			return
		}
		var req request
		if err := json.Unmarshal(raw, &req); err != nil {
			write(response{Error: "پیام نامعتبر است"})
			continue
		}
		switch req.Action {
		case "status":
			write(h.status())
		case "ping":
			write(response{OK: true, Status: h.statusText()})
		case "start":
			write(h.start(req.Config))
		case "stop":
			h.stop()
			write(response{OK: true, Status: "stopped"})
		case "test":
			write(h.test(req.Config))
		default:
			write(response{Error: "دستور ناشناخته: " + req.Action})
		}
	}
}

func findCore(dir string) string {
	if custom := os.Getenv("ARAL_SINGBOX"); custom != "" {
		if _, err := os.Stat(custom); err == nil {
			return custom
		}
	}
	names := []string{"sing-box", "sing-box.exe"}
	dirs := []string{dir, filepath.Join(dir, "core")}
	for _, d := range dirs {
		for _, name := range names {
			candidate := filepath.Join(d, name)
			if info, err := os.Stat(candidate); err == nil && !info.IsDir() {
				return candidate
			}
		}
	}
	if path, err := exec.LookPath("sing-box"); err == nil {
		return path
	}
	return ""
}

func (h *host) status() response {
	h.mu.Lock()
	defer h.mu.Unlock()
	core := h.coreVersion()
	res := response{OK: true, Status: h.statusLocked(), CoreVersion: core}
	if h.corePath == "" {
		res.Error = "هستهٔ sing-box پیدا نشد — نصب‌کننده را دوباره اجرا کنید"
	}
	return res
}

func (h *host) statusText() string {
	h.mu.Lock()
	defer h.mu.Unlock()
	return h.statusLocked()
}

func (h *host) statusLocked() string {
	if h.proc != nil {
		return "running"
	}
	return "stopped"
}

func (h *host) coreVersion() string {
	h.versionOnce.Do(func() {
		if h.corePath == "" {
			return
		}
		ctx, cancel := context.WithTimeout(context.Background(), 4*time.Second)
		defer cancel()
		out, err := exec.CommandContext(ctx, h.corePath, "version").Output()
		if err != nil {
			return
		}
		line := strings.SplitN(strings.TrimSpace(string(out)), "\n", 2)[0]
		h.version = strings.TrimSpace(strings.TrimPrefix(line, "sing-box version "))
	})
	return h.version
}

func (h *host) start(cfg json.RawMessage) response {
	h.mu.Lock()
	defer h.mu.Unlock()

	if len(cfg) == 0 {
		return response{Error: "کانفیگ ارسال نشده است"}
	}
	if h.corePath == "" {
		return response{Error: "هستهٔ sing-box پیدا نشد — نصب‌کننده را دوباره اجرا کنید"}
	}

	port, err := inboundPort(cfg)
	if err != nil {
		return response{Error: err.Error()}
	}
	if isListening(port) {
		return response{Error: fmt.Sprintf("پورت %d در حال استفاده است؛ اتصال دیگری باز است", port)}
	}
	if detail := h.validate(cfg); detail != "" {
		return response{Error: "کانفیگ معتبر نیست: " + detail}
	}

	h.stopLocked()

	if err := os.WriteFile(h.cfgPath, cfg, 0o600); err != nil {
		return response{Error: "نوشتن فایل کانفیگ ناموفق بود: " + err.Error()}
	}
	if err := h.launch(h.cfgPath); err != nil {
		return response{Error: err.Error()}
	}
	h.port = port
	if err := waitListening(port, startupTimeout); err != nil {
		h.stopLocked()
		return response{Error: "هسته بالا نیامد" + tailLog(h.logPath)}
	}
	return response{OK: true, Status: "running", Port: port, CoreVersion: h.coreVersion()}
}

func (h *host) test(cfg json.RawMessage) response {
	if len(cfg) == 0 {
		return response{Error: "کانفیگ ارسال نشده است"}
	}
	if h.corePath == "" {
		return response{Error: "هستهٔ sing-box پیدا نشد — نصب‌کننده را دوباره اجرا کنید"}
	}

	port, err := freePort()
	if err != nil {
		return response{Error: "پورت آزاد پیدا نشد"}
	}
	patched, err := patchTestConfig(cfg, port)
	if err != nil {
		return response{Error: err.Error()}
	}
	if detail := h.validate(patched); detail != "" {
		return response{Error: "کانفیگ معتبر نیست: " + detail}
	}

	tmp, err := os.CreateTemp(h.dir, "probe-*.json")
	if err != nil {
		return response{Error: "ساخت فایل تست ناموفق بود"}
	}
	tmpPath := tmp.Name()
	defer os.Remove(tmpPath)
	if _, err := tmp.Write(patched); err != nil {
		tmp.Close()
		return response{Error: "نوشتن فایل تست ناموفق بود"}
	}
	tmp.Close()

	cmd := exec.Command(h.corePath, "run", "-c", tmpPath)
	cmd.Dir = h.dir
	cmd.Stdout = io.Discard
	cmd.Stderr = io.Discard
	hideWindow(cmd)
	if err := cmd.Start(); err != nil {
		return response{Error: "اجرای هسته ناموفق بود: " + err.Error()}
	}
	defer func() {
		if cmd.Process != nil {
			_ = cmd.Process.Kill()
		}
		_ = cmd.Wait()
	}()

	if err := waitListening(port, startupTimeout); err != nil {
		return response{Error: "سرور پاسخ نداد (هسته بالا نیامد)"}
	}

	started := time.Now()
	if err := probeThroughSocks("127.0.0.1:"+strconv.Itoa(port), probeURL, probeTimeout); err != nil {
		return response{Error: err.Error()}
	}
	return response{OK: true, LatencyMs: time.Since(started).Milliseconds()}
}

func (h *host) validate(cfg json.RawMessage) string {
	tmp, err := os.CreateTemp(h.dir, "check-*.json")
	if err != nil {
		return ""
	}
	path := tmp.Name()
	defer os.Remove(path)
	if _, err := tmp.Write(cfg); err != nil {
		tmp.Close()
		return ""
	}
	tmp.Close()

	ctx, cancel := context.WithTimeout(context.Background(), 8*time.Second)
	defer cancel()
	out, err := exec.CommandContext(ctx, h.corePath, "check", "-c", path).CombinedOutput()
	if err == nil {
		return ""
	}
	return compact(string(out), 240)
}

func (h *host) launch(cfgPath string) error {
	logFile, err := os.Create(h.logPath)
	if err != nil {
		return fmt.Errorf("باز کردن فایل لاگ ناموفق بود: %v", err)
	}
	cmd := exec.Command(h.corePath, "run", "-c", cfgPath)
	cmd.Dir = h.dir
	cmd.Stdout = logFile
	cmd.Stderr = logFile
	hideWindow(cmd)
	if err := cmd.Start(); err != nil {
		logFile.Close()
		return fmt.Errorf("اجرای هسته ناموفق بود: %v", err)
	}
	done := make(chan struct{})
	h.proc = cmd
	h.done = done
	go func(c *exec.Cmd) {
		_ = c.Wait()
		close(done)
		h.mu.Lock()
		if h.proc == c {
			h.proc = nil
			h.done = nil
		}
		h.mu.Unlock()
		logFile.Close()
	}(cmd)
	return nil
}

func (h *host) stop() {
	h.mu.Lock()
	defer h.mu.Unlock()
	h.stopLocked()
}

func (h *host) stopLocked() {
	proc := h.proc
	done := h.done
	port := h.port
	if proc == nil || proc.Process == nil {
		return
	}
	h.proc = nil
	h.done = nil
	h.port = 0
	_ = proc.Process.Kill()

	if done != nil {
		select {
		case <-done:
		case <-time.After(shutdownTimeout):
		}
	}

	// The core releases the listener on exit; make sure a fast reconnect does
	// not race it and report "port already in use".
	if port > 0 {
		deadline := time.Now().Add(time.Second)
		for time.Now().Before(deadline) && isListening(port) {
			time.Sleep(40 * time.Millisecond)
		}
	}
}

func isListening(port int) bool {
	conn, err := net.DialTimeout("tcp", "127.0.0.1:"+strconv.Itoa(port), 250*time.Millisecond)
	if err != nil {
		return false
	}
	conn.Close()
	return true
}

func waitListening(port int, timeout time.Duration) error {
	deadline := time.Now().Add(timeout)
	for time.Now().Before(deadline) {
		if isListening(port) {
			return nil
		}
		time.Sleep(100 * time.Millisecond)
	}
	return fmt.Errorf("پورت %d باز نشد", port)
}

func freePort() (int, error) {
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		return 0, err
	}
	defer listener.Close()
	return listener.Addr().(*net.TCPAddr).Port, nil
}

func inboundPort(cfg json.RawMessage) (int, error) {
	var probe struct {
		Inbounds []struct {
			ListenPort int `json:"listen_port"`
		} `json:"inbounds"`
	}
	if err := json.Unmarshal(cfg, &probe); err != nil || len(probe.Inbounds) == 0 {
		return 0, fmt.Errorf("کانفیگ ورودی محلی ندارد")
	}
	port := probe.Inbounds[0].ListenPort
	if port <= 0 || port > 65535 {
		return 0, fmt.Errorf("پورت ورودی محلی معتبر نیست")
	}
	return port, nil
}

// patchTestConfig gives the throwaway core a free port and drops the clash API
// block so a probe can never collide with the live connection.
func patchTestConfig(cfg json.RawMessage, port int) ([]byte, error) {
	var root map[string]any
	if err := json.Unmarshal(cfg, &root); err != nil {
		return nil, fmt.Errorf("کانفیگ تست خوانده نشد")
	}
	inbounds, ok := root["inbounds"].([]any)
	if !ok || len(inbounds) == 0 {
		return nil, fmt.Errorf("کانفیگ تست ورودی ندارد")
	}
	first, ok := inbounds[0].(map[string]any)
	if !ok {
		return nil, fmt.Errorf("ورودی کانفیگ تست نامعتبر است")
	}
	first["listen_port"] = port
	delete(root, "experimental")
	return json.Marshal(root)
}

func probeThroughSocks(proxyAddr, target string, timeout time.Duration) error {
	transport := &http.Transport{
		DisableKeepAlives: true,
		DialContext: func(ctx context.Context, network, addr string) (net.Conn, error) {
			return socks5Connect(ctx, proxyAddr, addr)
		},
	}
	defer transport.CloseIdleConnections()
	client := &http.Client{Transport: transport, Timeout: timeout}

	req, err := http.NewRequest("GET", target, nil)
	if err != nil {
		return err
	}
	resp, err := client.Do(req)
	if err != nil {
		return fmt.Errorf("عبور از سرور ناموفق بود")
	}
	defer resp.Body.Close()
	_, _ = io.Copy(io.Discard, io.LimitReader(resp.Body, 4096))
	if resp.StatusCode >= 500 {
		return fmt.Errorf("سرور کد %d برگرداند", resp.StatusCode)
	}
	return nil
}

// socks5Connect speaks just enough SOCKS5 (no auth, CONNECT) to reach the local
// mixed inbound of the probe core.
func socks5Connect(ctx context.Context, proxyAddr, targetAddr string) (net.Conn, error) {
	dialer := net.Dialer{Timeout: 8 * time.Second}
	conn, err := dialer.DialContext(ctx, "tcp", proxyAddr)
	if err != nil {
		return nil, fmt.Errorf("اتصال به هستهٔ محلی ناموفق بود")
	}

	host, portText, err := net.SplitHostPort(targetAddr)
	if err != nil {
		conn.Close()
		return nil, err
	}
	port, err := strconv.Atoi(portText)
	if err != nil {
		conn.Close()
		return nil, err
	}

	if _, err := conn.Write([]byte{0x05, 0x01, 0x00}); err != nil {
		conn.Close()
		return nil, err
	}
	greeting := make([]byte, 2)
	if _, err := io.ReadFull(conn, greeting); err != nil || greeting[0] != 0x05 || greeting[1] != 0x00 {
		conn.Close()
		return nil, fmt.Errorf("پاسخ SOCKS5 نامعتبر بود")
	}

	var buf bytes.Buffer
	buf.Write([]byte{0x05, 0x01, 0x00})
	if ip := net.ParseIP(host); ip != nil && ip.To4() != nil {
		buf.WriteByte(0x01)
		buf.Write(ip.To4())
	} else if ip != nil {
		buf.WriteByte(0x04)
		buf.Write(ip.To16())
	} else {
		if len(host) > 255 {
			conn.Close()
			return nil, fmt.Errorf("آدرس مقصد طولانی است")
		}
		buf.WriteByte(0x03)
		buf.WriteByte(byte(len(host)))
		buf.WriteString(host)
	}
	portBytes := make([]byte, 2)
	binary.BigEndian.PutUint16(portBytes, uint16(port))
	buf.Write(portBytes)

	if _, err := conn.Write(buf.Bytes()); err != nil {
		conn.Close()
		return nil, err
	}

	reply := make([]byte, 4)
	if _, err := io.ReadFull(conn, reply); err != nil {
		conn.Close()
		return nil, fmt.Errorf("پاسخ SOCKS5 دریافت نشد")
	}
	if reply[1] != 0x00 {
		conn.Close()
		return nil, fmt.Errorf("سرور اتصال را رد کرد (کد %d)", reply[1])
	}
	switch reply[3] {
	case 0x01:
		_, _ = io.CopyN(io.Discard, conn, 6)
	case 0x03:
		length := make([]byte, 1)
		if _, err := io.ReadFull(conn, length); err != nil {
			conn.Close()
			return nil, err
		}
		_, _ = io.CopyN(io.Discard, conn, int64(length[0])+2)
	case 0x04:
		_, _ = io.CopyN(io.Discard, conn, 18)
	}
	return conn, nil
}

func tailLog(path string) string {
	data, err := os.ReadFile(path)
	if err != nil || len(data) == 0 {
		return ""
	}
	return " — " + compact(string(data), 200)
}

func compact(text string, max int) string {
	text = strings.Join(strings.Fields(text), " ")
	if len(text) > max {
		text = text[:max] + "…"
	}
	return strings.TrimSpace(text)
}

// --- native messaging framing ---

func readMessage(r *bufio.Reader) ([]byte, error) {
	var length uint32
	if err := binary.Read(r, binary.LittleEndian, &length); err != nil {
		return nil, err
	}
	if length == 0 || length > 32<<20 {
		return nil, fmt.Errorf("طول پیام نامعتبر است")
	}
	buf := make([]byte, length)
	if _, err := io.ReadFull(r, buf); err != nil {
		return nil, err
	}
	return buf, nil
}

func write(msg response) {
	writeMu.Lock()
	defer writeMu.Unlock()
	payload, err := json.Marshal(msg)
	if err != nil {
		return
	}
	if err := binary.Write(os.Stdout, binary.LittleEndian, uint32(len(payload))); err != nil {
		return
	}
	_, _ = os.Stdout.Write(payload)
}
