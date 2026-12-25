package main

import (
	"fmt"
	"log"
	"net/http"
	"os"

	"go-appwrite/main/internal/handlers"
	"go-appwrite/main/internal/middleware"
)

func main() {
	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}

	mux := http.NewServeMux()

	// Health check (public)
	mux.HandleFunc("GET /health", handlers.HealthCheck)

	// API routes with zero-trust auth
	api := http.NewServeMux()

	// Items Data Access (wrapped in Auth middleware, strict ownership enforced)
	api.Handle("GET /items", middleware.RequireAuth(http.HandlerFunc(handlers.ListItems)))
	api.Handle("POST /items", middleware.RequireAuth(http.HandlerFunc(handlers.CreateItem)))
	api.Handle("GET /items/get", middleware.RequireAuth(http.HandlerFunc(handlers.GetItem)))
	api.Handle("PUT /items", middleware.RequireAuth(http.HandlerFunc(handlers.UpdateItem)))
	api.Handle("DELETE /items", middleware.RequireAuth(http.HandlerFunc(handlers.DeleteItem)))

	// Projects Data Access (wrapped in Auth middleware, ownership enforcement, team queries & immutable createdBy/teamId)
	api.Handle("GET /projects", middleware.RequireAuth(http.HandlerFunc(handlers.ListProjects)))
	api.Handle("POST /projects", middleware.RequireAuth(http.HandlerFunc(handlers.CreateProject)))
	api.Handle("GET /projects/get", middleware.RequireAuth(http.HandlerFunc(handlers.GetProject)))
	api.Handle("PUT /projects", middleware.RequireAuth(http.HandlerFunc(handlers.UpdateProject)))
	api.Handle("DELETE /projects", middleware.RequireAuth(http.HandlerFunc(handlers.DeleteProject)))

	// Centralized Storage Operations (Base64 <-> InputFile conversion rules)
	api.Handle("POST /storage/upload", middleware.RequireAuth(http.HandlerFunc(handlers.UploadFile)))
	api.Handle("GET /storage/download", middleware.RequireAuth(http.HandlerFunc(handlers.GetFileDataUrl)))
	api.Handle("DELETE /storage/file", middleware.RequireAuth(http.HandlerFunc(handlers.DeleteFile)))

	// Centralized Messaging Operations (Email, Push, SMS)
	api.Handle("POST /messaging/email", middleware.RequireAuth(http.HandlerFunc(handlers.SendEmailHandler)))
	api.Handle("POST /messaging/push", middleware.RequireAuth(http.HandlerFunc(handlers.SendPushHandler)))
	api.Handle("POST /messaging/sms", middleware.RequireAuth(http.HandlerFunc(handlers.SendSMSHandler)))

	// Console & Instance Management Routes
	api.Handle("GET /console/info", middleware.RequireAuth(http.HandlerFunc(handlers.GetConsoleInfo)))

	mux.Handle("/api/", http.StripPrefix("/api", api))

	// Economy & CogniOps API Routes (public)
	mux.HandleFunc("GET /api/xi/floor", handlers.GetXiFloor)
	mux.HandleFunc("POST /api/xi/burn", handlers.BurnXi)
	mux.HandleFunc("POST /api/xi/poa-reward", handlers.CalculatePoAReward)
	mux.HandleFunc("GET /api/xi/sankey", handlers.GetXiSankey)
	mux.HandleFunc("GET /api/xi/governance", handlers.GetXiGovernance)

	// Telemetry (public)
	mux.HandleFunc("GET /api/telemetry/sse", handlers.TelemetrySSE)

	addr := fmt.Sprintf(":%s", port)
	log.Printf("Appwrite Go Server listening on %s", addr)
	if err := http.ListenAndServe(addr, middleware.RecoverAndTrack(mux)); err != nil {
		log.Fatalf("Server failed to start: %v", err)
	}
}
