// Command wisp-desktop is the desktop client: a native window on a wisp server.
//
// It loads the interface from the server itself instead of embedding a copy: the client, its HUD and
// the streamed sessions under /s/ rely on sharing one origin.
package main

import (
	_ "embed"
	"log"
	"os"
	"path/filepath"
	"runtime"

	"github.com/wailsapp/wails/v3/pkg/application"
)

//go:embed icon.png
var icon []byte

func main() {
	configDir, err := os.UserConfigDir()
	if err != nil {
		log.Fatal(err)
	}

	// WebKitGTK's DMA-BUF renderer leaves the window blank on some GPU and driver combinations.
	if _, set := os.LookupEnv("WEBKIT_DISABLE_DMABUF_RENDERER"); !set {
		_ = os.Setenv("WEBKIT_DISABLE_DMABUF_RENDERER", "1")
	}

	app := application.New(application.Options{
		Name:        "Wisp",
		Description: "Desktop client for a wisp server",
		Icon:        icon,
		Assets:      application.AssetOptions{Handler: newConnectHandler(filepath.Join(configDir, "wisp", "server"))},
		Linux:       application.LinuxOptions{ProgramName: "wisp"},
		Mac:         application.MacOptions{ApplicationShouldTerminateAfterLastWindowClosed: true},
	})

	var window *application.WebviewWindow
	menu := app.Menu.New()
	server := menu
	if runtime.GOOS == "darwin" {
		menu.AddRole(application.AppMenu)
		menu.AddRole(application.EditMenu)
		server = menu.AddSubmenu("Server")
	}
	server.Add("Home").OnClick(func(*application.Context) { window.SetURL("/") })
	server.Add("Change server…").OnClick(func(*application.Context) { window.SetURL("/?change") })
	app.Menu.Set(menu)

	window = app.Window.NewWithOptions(application.WebviewWindowOptions{
		Title:              "Wisp",
		Width:              1280,
		Height:             800,
		MinWidth:           800,
		MinHeight:          600,
		BackgroundColour:   application.NewRGB(11, 11, 13),
		UseApplicationMenu: true,
		Linux: application.LinuxWindow{
			Icon:             icon,
			WebviewGpuPolicy: application.WebviewGpuPolicyAlways,
			MenuStyle:        application.LinuxMenuStylePrimaryMenu,
		},
	})

	if err := app.Run(); err != nil {
		log.Fatal(err)
	}
}
