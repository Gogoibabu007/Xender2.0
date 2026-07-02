@echo off
echo Starting Python HTTP Web Server for GogoiShare on port 8000...
start "" "http://localhost:8000"
python -m http.server 8000
