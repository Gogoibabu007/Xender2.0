/* -------------------------------------------------------------
 * GOGOISHARE - CLIENT APPLICATION SCRIPT
 * Auth management, P2P files chunk-slicing, Live Movie Broadcast, UI
 * ------------------------------------------------------------- */

// Global State
let currentUser = null;
let googleClientId = '';
let peer = null;
let activeConnection = null;  // Data connection
let activeMediaCall = null;   // Live video stream
let activeView = 'login-screen';
let activeWorkTab = 'files';

// File sharing state variables
let selectedFile = null;
const CHUNK_SIZE = 16384;     // 16 KB WebRTC safe data channel buffer size
let fileBuffer = [];
let receivedFileInfo = null;
let transferStartTime = 0;
let transferSpeedInterval = null;

// Cinema state variables
let selectedCinemaFile = null;
let isHostBroadcasting = false;

// List of completed incoming transfers
let receivedFiles = [];

// --- 1. PARTICLE CANVAS ANIMATION ---
const canvas = document.getElementById('particle-canvas');
const ctx = canvas.getContext('2d');
let particles = [];
let mouse = { x: null, y: null, radius: 150 };

function resizeCanvas() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
}
window.addEventListener('resize', resizeCanvas);
resizeCanvas();

window.addEventListener('mousemove', (e) => {
    mouse.x = e.x;
    mouse.y = e.y;
});
window.addEventListener('mouseleave', () => {
    mouse.x = null;
    mouse.y = null;
});

class Particle {
    constructor() {
        this.x = Math.random() * canvas.width;
        this.y = Math.random() * canvas.height;
        this.size = Math.random() * 2 + 1;
        this.speedX = Math.random() * 0.5 - 0.25;
        this.speedY = Math.random() * 0.5 - 0.25;
        this.color = Math.random() > 0.5 ? 'rgba(139, 92, 246, 0.25)' : 'rgba(16, 185, 129, 0.25)';
    }
    update() {
        this.x += this.speedX;
        this.y += this.speedY;

        if (this.x < 0 || this.x > canvas.width) this.speedX *= -1;
        if (this.y < 0 || this.y > canvas.height) this.speedY *= -1;

        if (mouse.x != null && mouse.y != null) {
            let dx = mouse.x - this.x;
            let dy = mouse.y - this.y;
            let distance = Math.sqrt(dx * dx + dy * dy);
            if (distance < mouse.radius) {
                let force = (mouse.radius - distance) / mouse.radius;
                let dirX = dx / distance;
                let dirY = dy / distance;
                this.x -= dirX * force * 1.5;
                this.y -= dirY * force * 1.5;
            }
        }
    }
    draw() {
        ctx.fillStyle = this.color;
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
        ctx.fill();
    }
}

function initParticles() {
    particles = [];
    const count = Math.floor((canvas.width * canvas.height) / 13000);
    for (let i = 0; i < Math.min(count, 100); i++) {
        particles.push(new Particle());
    }
}
initParticles();
window.addEventListener('resize', initParticles);

function animateParticles() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (let i = 0; i < particles.length; i++) {
        particles[i].update();
        particles[i].draw();
        
        for (let j = i + 1; j < particles.length; j++) {
            let dx = particles[i].x - particles[j].x;
            let dy = particles[i].y - particles[j].y;
            let dist = Math.sqrt(dx * dx + dy * dy);
            if (dist < 110) {
                let opacity = (110 - dist) / 110 * 0.15;
                ctx.strokeStyle = `rgba(139, 92, 246, ${opacity})`;
                ctx.lineWidth = 0.8;
                ctx.beginPath();
                ctx.moveTo(particles[i].x, particles[i].y);
                ctx.lineTo(particles[j].x, particles[j].y);
                ctx.stroke();
            }
        }
    }
    requestAnimationFrame(animateParticles);
}
animateParticles();


// --- 2. AUTHENTICATION ---

document.addEventListener('DOMContentLoaded', () => {
    const savedClientId = localStorage.getItem('google_client_id');
    if (savedClientId) {
        googleClientId = savedClientId;
        document.getElementById('google-client-id').value = savedClientId;
        initGoogleSignIn();
    }
    
    const savedUser = sessionStorage.getItem('gogoishare_user');
    if (savedUser) {
        currentUser = JSON.parse(savedUser);
        enterDashboard();
    }
});

function switchLoginTab(tab) {
    document.querySelectorAll('.tab-btn').forEach(t => t.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
    
    if (tab === 'google') {
        document.getElementById('btn-tab-google').classList.add('active');
        document.getElementById('auth-google-content').classList.add('active');
    } else {
        document.getElementById('btn-tab-dev').classList.add('active');
        document.getElementById('auth-dev-content').classList.add('active');
    }
}

function saveClientId() {
    const idInput = document.getElementById('google-client-id').value.trim();
    if (!idInput) {
        showToast('Please enter a valid Client ID', 'error');
        return;
    }
    googleClientId = idInput;
    localStorage.setItem('google_client_id', idInput);
    showToast('Client ID saved!', 'success');
    initGoogleSignIn();
}

function initGoogleSignIn() {
    if (!googleClientId) return;
    
    try {
        if (typeof google === 'undefined' || !google.accounts || !google.accounts.id) {
            setTimeout(initGoogleSignIn, 1000);
            return;
        }
        
        google.accounts.id.initialize({
            client_id: googleClientId,
            callback: handleGoogleAuthResponse
        });
        
        google.accounts.id.renderButton(
            document.getElementById('google-signin-btn'),
            { theme: 'dark', size: 'large', width: '280px', shape: 'pill' }
        );
    } catch (err) {
        console.error('Google Sign-In fail:', err);
        document.getElementById('google-auth-error').innerText = 'Google SDK init error. check console.';
    }
}

function handleGoogleAuthResponse(response) {
    try {
        const idToken = response.credential;
        const base64Url = idToken.split('.')[1];
        const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
        const jsonPayload = decodeURIComponent(window.atob(base64).split('').map(c => {
            return '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2);
        }).join(''));
        
        const payload = JSON.parse(jsonPayload);
        currentUser = {
            name: payload.name,
            email: payload.email,
            picture: payload.picture,
            type: 'google'
        };
        
        sessionStorage.setItem('gogoishare_user', JSON.stringify(currentUser));
        showToast(`Signed in as ${currentUser.name}`, 'success');
        enterDashboard();
    } catch (err) {
        console.error('JWT parse error:', err);
        showToast('Sign-In decoding failed.', 'error');
    }
}

function handleDevLogin(event) {
    event.preventDefault();
    const email = document.getElementById('dev-email').value.trim();
    const name = document.getElementById('dev-name').value.trim();
    
    if (!email || !name) {
        showToast('Please enter email and name', 'error');
        return;
    }
    
    currentUser = {
        name: name,
        email: email,
        picture: `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(email)}`,
        type: 'developer'
    };
    
    sessionStorage.setItem('gogoishare_user', JSON.stringify(currentUser));
    showToast(`Logged in: ${name}`, 'success');
    enterDashboard();
}

function switchView(viewId) {
    document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
    document.getElementById(viewId).classList.add('active');
    activeView = viewId;
}

function enterDashboard() {
    switchView('dashboard-screen');
    
    document.getElementById('user-avatar').src = currentUser.picture;
    document.getElementById('user-display-name').innerText = currentUser.name;
    document.getElementById('user-email-text').innerText = currentUser.email;
    document.getElementById('my-peer-email').innerText = currentUser.email;
    
    // Connect to signaling
    initPeerConnection();
}

function handleLogout() {
    disconnectFromPeer();
    
    if (peer) {
        peer.destroy();
        peer = null;
    }
    
    currentUser = null;
    sessionStorage.removeItem('gogoishare_user');
    
    document.getElementById('my-peer-email').innerText = 'loading...';
    document.getElementById('network-status-text').innerText = 'Disconnected';
    document.getElementById('network-status-dot').className = 'status-dot red';
    
    switchView('login-screen');
    showToast('Logged out', 'info');
    
    setTimeout(initGoogleSignIn, 500);
}


// --- 3. PEERJS NETWORK CONTROL ---

function initPeerConnection() {
    if (peer) return;
    
    const sanitizedId = currentUser.email.toLowerCase().replace(/[^a-z0-9]/g, '_');
    
    document.getElementById('network-status-text').innerText = 'Registering on network...';
    document.getElementById('network-status-dot').className = 'status-dot orange pulse';
    
    peer = new Peer(sanitizedId, {
        debug: 1,
        config: {
            iceServers: [
                { urls: 'stun:stun.l.google.com:19302' },
                { urls: 'stun:stun1.l.google.com:19302' }
            ]
        }
    });
    
    peer.on('open', (id) => {
        document.getElementById('network-status-text').innerText = 'Ready to share';
        document.getElementById('network-status-dot').className = 'status-dot green pulse';
    });
    
    // Receive data channel connection
    peer.on('connection', (conn) => {
        handleIncomingConnection(conn);
    });
    
    // Receive incoming call (Media stream for Live Video)
    peer.on('call', (call) => {
        handleIncomingCinemaCall(call);
    });
    
    peer.on('error', (err) => {
        console.error('Signaling Error:', err);
        if (err.type === 'unavailable-id') {
            showToast('Account active on another browser/tab.', 'error');
            handleLogout();
        } else if (err.type === 'peer-not-found') {
            showToast('Peer user not found online.', 'error');
            resetConnectingUI();
        } else {
            showToast(`Error: ${err.type}`, 'error');
        }
    });
    
    peer.on('disconnected', () => {
        document.getElementById('network-status-text').innerText = 'Disconnected. Reconnecting...';
        document.getElementById('network-status-dot').className = 'status-dot orange pulse';
        peer.reconnect();
    });
}

function initiateConnection(event) {
    event.preventDefault();
    const targetEmail = document.getElementById('peer-email-input').value.trim();
    
    if (!targetEmail) return;
    if (targetEmail.toLowerCase() === currentUser.email.toLowerCase()) {
        showToast('You cannot connect to yourself.', 'error');
        return;
    }
    
    const sanitizedTargetId = targetEmail.toLowerCase().replace(/[^a-z0-9]/g, '_');
    
    showToast(`Connecting to ${targetEmail}...`, 'info');
    document.getElementById('btn-connect-peer').innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Connecting...';
    document.getElementById('btn-connect-peer').disabled = true;
    
    const conn = peer.connect(sanitizedTargetId, {
        metadata: {
            name: currentUser.name,
            email: currentUser.email,
            picture: currentUser.picture
        }
    });
    
    setupConnectionEvents(conn);
}

function handleIncomingConnection(conn) {
    if (activeConnection) {
        // Refuse multiple connections for simplicity
        conn.on('open', () => {
            conn.send({ type: 'refuse', message: 'User is already connected to another peer.' });
            setTimeout(() => conn.close(), 500);
        });
        return;
    }
    
    setupConnectionEvents(conn);
}

function setupConnectionEvents(conn) {
    activeConnection = conn;
    
    conn.on('open', () => {
        showToast(`Connected to peer!`, 'success');
        
        // Render peer identity badges
        const meta = conn.metadata || {};
        document.getElementById('connected-peer-name').innerText = meta.name || 'Peer';
        document.getElementById('connected-peer-email').innerText = meta.email || 'peer@email.com';
        document.getElementById('connected-peer-avatar').src = meta.picture || `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(meta.email || 'peer')}`;
        
        document.getElementById('connected-peer-container').classList.add('active');
        document.getElementById('connect-peer-form').style.display = 'none';
        
        // Unlock main action panels
        document.getElementById('panel-locked-overlay').classList.add('hidden');
        
        // Reset connecting button
        resetConnectingUI();
    });
    
    conn.on('data', (data) => {
        // Handle custom P2P communication signals
        if (data.byteLength !== undefined) {
            // Raw binary buffer representing a file slice chunk
            handleReceivedFileChunk(data);
        } else {
            handleSystemSignal(data);
        }
    });
    
    conn.on('close', () => {
        handleConnectionClosed();
    });
    
    conn.on('error', (err) => {
        console.error('Data channel error:', err);
        handleConnectionClosed();
    });
}

function handleSystemSignal(data) {
    switch (data.type) {
        case 'refuse':
            showToast(data.message, 'error');
            disconnectFromPeer();
            break;
            
        case 'disconnect':
            showToast('Peer disconnected.', 'info');
            handleConnectionClosed();
            break;
            
        // File transfer protocol signals
        case 'file-start':
            receivedFileInfo = {
                name: data.name,
                size: data.size,
                type: data.typeStr
            };
            fileBuffer = [];
            showToast(`Incoming file: ${data.name}`, 'info');
            
            // Show receiver progress UI
            showProgressUI('Incoming File...', data.size);
            break;
            
        case 'file-end':
            assembleReceivedFile();
            break;
            
        // Cinema broadcast signals
        case 'cinema-sync':
            showToast(`Cinema alert: Host ${data.action} video`, 'info');
            syncRemoteVideo(data);
            break;
    }
}

function handleConnectionClosed() {
    activeConnection = null;
    
    // Stop Cinema streams if active
    if (activeMediaCall) {
        activeMediaCall.close();
        activeMediaCall = null;
    }
    
    // Lock work panels
    document.getElementById('panel-locked-overlay').classList.remove('hidden');
    
    // Hide peer profile widget
    document.getElementById('connected-peer-container').classList.remove('active');
    document.getElementById('connect-peer-form').style.display = 'block';
    
    // Hide progress cards and preview frames
    document.getElementById('transfer-progress-container').classList.remove('active');
    closeMediaPreview();
    
    // Hide movie boards
    stopCinemaStream();
    exitCinemaReceiver();
    
    showToast('Peer connection terminated.', 'info');
}

function disconnectFromPeer() {
    if (activeConnection) {
        activeConnection.send({ type: 'disconnect' });
        setTimeout(() => {
            if (activeConnection) {
                activeConnection.close();
                handleConnectionClosed();
            }
        }, 300);
    } else {
        handleConnectionClosed();
    }
}

function resetConnectingUI() {
    const btn = document.getElementById('btn-connect-peer');
    btn.innerHTML = '<i class="fa-solid fa-plug"></i> Establish Connection';
    btn.disabled = false;
}


// --- 4. P2P FILE TRANSFER IMPLEMENTATION (Chunk slicing & compilation) ---

function triggerFileSelect() {
    document.getElementById('file-input').click();
}

function handleFileSelected(event) {
    const file = event.target.files[0];
    if (!file) return;
    
    selectedFile = file;
    
    const nameEl = document.getElementById('selected-file-name');
    const sizeEl = document.getElementById('selected-file-size');
    const iconEl = document.getElementById('selected-file-icon');
    
    nameEl.innerText = file.name;
    sizeEl.innerText = formatBytes(file.size);
    
    // Dynamic styling of file icons
    if (file.type.startsWith('video/')) {
        iconEl.className = 'fa-solid fa-file-video';
        iconEl.style.color = '#8b5cf6';
    } else if (file.type.startsWith('image/')) {
        iconEl.className = 'fa-solid fa-file-image';
        iconEl.style.color = '#10b981';
    } else {
        iconEl.className = 'fa-solid fa-file-invoice';
        iconEl.style.color = '#6b7280';
    }
    
    document.getElementById('selected-file-container').classList.add('active');
}

function clearSelectedFile() {
    selectedFile = null;
    document.getElementById('file-input').value = '';
    document.getElementById('selected-file-container').classList.remove('active');
}

// Slice file into binary chunks and send sequentially
async function sendSelectedFile() {
    if (!selectedFile || !activeConnection) return;
    
    const file = selectedFile;
    
    // Send file description header metadata
    activeConnection.send({
        type: 'file-start',
        name: file.name,
        size: file.size,
        typeStr: file.type
    });
    
    showProgressUI('Sending File...', file.size);
    
    let offset = 0;
    const reader = new FileReader();
    
    // Clear select interface
    clearSelectedFile();
    
    const readSlice = () => {
        if (offset < file.size) {
            const slice = file.slice(offset, offset + CHUNK_SIZE);
            reader.readAsArrayBuffer(slice);
        } else {
            // Send end marker
            activeConnection.send({ type: 'file-end' });
            showToast('File transfer completed!', 'success');
            setTimeout(() => {
                document.getElementById('transfer-progress-container').classList.remove('active');
            }, 2000);
        }
    };
    
    reader.onload = (e) => {
        const buffer = e.target.result;
        
        // Dispatch raw chunk buffer
        if (activeConnection && activeConnection.open) {
            activeConnection.send(buffer);
            offset += buffer.byteLength;
            
            // Update percentage bar
            updateProgressPercentage(offset, file.size);
            
            // Introduce minor WebRTC backpressure delay to prevent pipeline overflow
            setTimeout(readSlice, 2);
        } else {
            showToast('Transfer interrupted: connection lost.', 'error');
            document.getElementById('transfer-progress-container').classList.remove('active');
        }
    };
    
    transferStartTime = Date.now();
    readSlice();
}

// Buffer incoming chunks
function handleReceivedFileChunk(chunk) {
    if (!receivedFileInfo) return;
    
    fileBuffer.push(chunk);
    
    const receivedBytes = fileBuffer.length * CHUNK_SIZE;
    updateProgressPercentage(Math.min(receivedBytes, receivedFileInfo.size), receivedFileInfo.size);
}

// Compile received file chunks into single Blob and map download triggers
function assembleReceivedFile() {
    if (!receivedFileInfo) return;
    
    const blob = new Blob(fileBuffer, { type: receivedFileInfo.type });
    const blobUrl = URL.createObjectURL(blob);
    
    const receivedItem = {
        name: receivedFileInfo.name,
        size: receivedFileInfo.size,
        type: receivedFileInfo.type,
        url: blobUrl
    };
    
    receivedFiles.unshift(receivedItem);
    renderReceivedFilesList();
    
    showToast(`Successfully received file: ${receivedFileInfo.name}`, 'success');
    
    // Clear buffer indicators
    fileBuffer = [];
    receivedFileInfo = null;
    document.getElementById('transfer-progress-container').classList.remove('active');
    
    // Standard audio notification
    playCompletionBeep();
}

function renderReceivedFilesList() {
    const list = document.getElementById('received-files-list');
    const emptyState = document.getElementById('received-empty-state');
    
    if (receivedFiles.length === 0) {
        list.innerHTML = '';
        list.appendChild(emptyState);
        return;
    }
    
    // Clear list
    list.innerHTML = '';
    
    receivedFiles.forEach((file, index) => {
        const item = document.createElement('div');
        item.className = 'received-item';
        
        // Dynamic file type icon
        let iconClass = 'fa-solid fa-file';
        if (file.type.startsWith('video/')) iconClass = 'fa-solid fa-file-video';
        else if (file.type.startsWith('image/')) iconClass = 'fa-solid fa-file-image';
        
        // Render buttons. Video/Image triggers reveal preview box.
        const canPreview = file.type.startsWith('video/') || file.type.startsWith('image/');
        const previewBtnHtml = canPreview 
            ? `<button class="btn-act btn-preview-trigger" onclick="openMediaPreview(${index})"><i class="fa-solid fa-eye"></i> Preview</button>`
            : '';
            
        item.innerHTML = `
            <i class="${iconClass}"></i>
            <div class="received-item-meta">
                <h5 title="${file.name}">${file.name}</h5>
                <span>${formatBytes(file.size)}</span>
            </div>
            <div class="received-item-actions">
                ${previewBtnHtml}
                <a href="${file.url}" download="${file.name}" class="btn-act btn-success" style="text-decoration: none;">
                    <i class="fa-solid fa-download"></i> Save
                </a>
            </div>
        `;
        list.appendChild(item);
    });
}


// --- 5. SMART MEDIA PREVIEWER CONTROL ---

function openMediaPreview(index) {
    const file = receivedFiles[index];
    if (!file) return;
    
    const previewBox = document.getElementById('media-preview-box');
    const videoPlayer = document.getElementById('received-video-player');
    const imgPreview = document.getElementById('received-image-preview');
    
    // Stop playing any running videos
    videoPlayer.pause();
    videoPlayer.src = '';
    videoPlayer.classList.remove('active');
    
    imgPreview.src = '';
    imgPreview.classList.remove('active');
    
    if (file.type.startsWith('video/')) {
        videoPlayer.src = file.url;
        videoPlayer.classList.add('active');
        videoPlayer.play().catch(e => console.log("Autoplay blocked", e));
    } else if (file.type.startsWith('image/')) {
        imgPreview.src = file.url;
        imgPreview.classList.add('active');
    }
    
    previewBox.classList.add('active');
    previewBox.scrollIntoView({ behavior: 'smooth' });
}

function closeMediaPreview() {
    const previewBox = document.getElementById('media-preview-box');
    const videoPlayer = document.getElementById('received-video-player');
    
    videoPlayer.pause();
    videoPlayer.src = '';
    
    previewBox.classList.remove('active');
}


// --- 6. LIVE CINEMA STREAM BROADCAST (Co-Watch Cinema Sync) ---

function handleCinemaFileSelected(event) {
    const file = event.target.files[0];
    if (!file) return;
    
    selectedCinemaFile = file;
    document.getElementById('cinema-file-name').innerText = file.name;
    document.getElementById('btn-start-cinema').disabled = false;
}

// Host Starts Broadcasting local movie
async function startCinemaStream() {
    if (!selectedCinemaFile || !activeConnection) return;
    
    try {
        const localPlayer = document.getElementById('cinema-local-player');
        
        // Map local file to player
        const fileUrl = URL.createObjectURL(selectedCinemaFile);
        localPlayer.src = fileUrl;
        localPlayer.load();
        
        // Capture Media stream from player canvas buffer
        // Note: captureStream() captures audio and video tracks currently playing
        let stream;
        if (localPlayer.captureStream) {
            stream = localPlayer.captureStream();
        } else if (localPlayer.mozCaptureStream) {
            stream = localPlayer.mozCaptureStream();
        } else {
            throw new Error('captureStream() is not supported in this browser.');
        }
        
        // Connect media call using captured stream
        const targetPeerId = activeConnection.peer;
        showToast('Initiating cinema broadcast...', 'info');
        
        activeMediaCall = peer.call(targetPeerId, stream, {
            metadata: {
                type: 'cinema-invite',
                hostName: currentUser.name
            }
        });
        
        setupHostCinemaEvents(localPlayer);
        
        isHostBroadcasting = true;
        
        // Show video screen layout
        document.getElementById('cinema-local-theater').classList.add('active');
        document.getElementById('stream-setup-panel').style.display = 'none';
        
        // Start playing local video
        localPlayer.play();
        
    } catch (err) {
        console.error('Cinema setup failed:', err);
        showToast(`Cinema error: ${err.message}`, 'error');
    }
}

function setupHostCinemaEvents(localPlayer) {
    // Send periodic synchronization play signals to receiver
    const syncPlayback = (action) => {
        if (activeConnection && activeConnection.open) {
            activeConnection.send({
                type: 'cinema-sync',
                action: action,
                time: localPlayer.currentTime
            });
        }
    };
    
    localPlayer.onplay = () => syncPlayback('play');
    localPlayer.onpause = () => syncPlayback('pause');
    localPlayer.onseeking = () => syncPlayback('seek');
}

function stopCinemaStream() {
    const localPlayer = document.getElementById('cinema-local-player');
    localPlayer.pause();
    localPlayer.src = '';
    
    if (activeMediaCall) {
        activeMediaCall.close();
        activeMediaCall = null;
    }
    
    isHostBroadcasting = false;
    
    document.getElementById('cinema-local-theater').classList.remove('active');
    document.getElementById('stream-setup-panel').style.display = 'block';
    
    // Clear movie file picker
    selectedCinemaFile = null;
    document.getElementById('cinema-file-input').value = '';
    document.getElementById('cinema-file-name').innerText = 'No movie file selected';
    document.getElementById('btn-start-cinema').disabled = true;
}

// Receiver handles incoming Call (Cinema stream check)
let incomingCinemaCall = null;
function handleIncomingCinemaCall(call) {
    if (call.metadata && call.metadata.type === 'cinema-invite') {
        incomingCinemaCall = call;
        
        document.getElementById('inviter-name').innerText = call.metadata.hostName || 'Peer';
        document.getElementById('inviter-avatar').src = `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(call.peer)}`;
        
        // Show cinema invitation dialog
        document.getElementById('incoming-call-modal').classList.add('active');
        playIncomingRingBeep();
    } else {
        // Just reject normal call requests if not formatted
        call.answer();
        setTimeout(() => call.close(), 500);
    }
}

function acceptCinemaInvite() {
    if (!incomingCinemaCall) return;
    
    document.getElementById('incoming-call-modal').classList.remove('active');
    
    // Answer the call
    incomingCinemaCall.answer();
    
    activeMediaCall = incomingCinemaCall;
    
    // Listen for incoming media stream
    incomingCinemaCall.on('stream', (remoteStream) => {
        console.log('Received remote cinema media stream');
        
        const remotePlayer = document.getElementById('cinema-remote-player');
        remotePlayer.srcObject = remoteStream;
        
        // Transition receiver interface
        document.getElementById('cinema-remote-theater').classList.add('active');
        document.getElementById('stream-setup-panel').style.display = 'none';
        
        remotePlayer.play().catch(e => console.log('Remote play error', e));
    });
    
    incomingCinemaCall.on('close', () => {
        exitCinemaReceiver();
    });
    
    incomingCinemaCall.on('error', (err) => {
        console.error('Cinema stream error:', err);
        exitCinemaReceiver();
    });
    
    incomingCinemaCall = null;
}

function declineCinemaInvite() {
    if (incomingCinemaCall) {
        incomingCinemaCall.close();
        incomingCinemaCall = null;
    }
    document.getElementById('incoming-call-modal').classList.remove('active');
}

// Sync receiver player with host play/pause/seek events
function syncRemoteVideo(data) {
    const remotePlayer = document.getElementById('cinema-remote-player');
    if (!remotePlayer) return;
    
    // Max allowable delay discrepancy
    const DELAY_TOLERANCE = 0.5; 
    
    if (data.action === 'play') {
        remotePlayer.play().catch(e => console.log(e));
    } else if (data.action === 'pause') {
        remotePlayer.pause();
    }
    
    if (Math.abs(remotePlayer.currentTime - data.time) > DELAY_TOLERANCE) {
        remotePlayer.currentTime = data.time;
    }
}

function exitCinemaReceiver() {
    const remotePlayer = document.getElementById('cinema-remote-player');
    remotePlayer.pause();
    remotePlayer.srcObject = null;
    
    if (activeMediaCall) {
        activeMediaCall.close();
        activeMediaCall = null;
    }
    
    document.getElementById('cinema-remote-theater').classList.remove('active');
    document.getElementById('stream-setup-panel').style.display = 'block';
    
    showToast('Left cinema theater', 'info');
}


// --- 7. VIEW & WORK TABS NAVIGATION ---

function switchWorkTab(tabId) {
    document.querySelectorAll('.tab-header-btn').forEach(btn => btn.classList.remove('active'));
    document.querySelectorAll('.work-tab-content').forEach(content => content.classList.remove('active'));
    
    document.getElementById(`tab-btn-${tabId}`).classList.add('active');
    document.getElementById(`work-tab-${tabId}`).classList.add('active');
    activeWorkTab = tabId;
}


// --- 8. UI PROGRESS METRICS & TOAST UTILITIES ---

function showProgressUI(title, totalSize) {
    const container = document.getElementById('transfer-progress-container');
    document.getElementById('progress-direction').innerText = title;
    document.getElementById('progress-percentage-val').innerText = '0%';
    document.getElementById('progress-fill-bar').style.width = '0%';
    document.getElementById('progress-speed').innerText = '0 KB/s';
    document.getElementById('progress-remaining').innerText = 'Calculating time...';
    
    container.classList.add('active');
}

function updateProgressPercentage(completed, total) {
    const percent = Math.round((completed / total) * 100);
    document.getElementById('progress-percentage-val').innerText = `${percent}%`;
    document.getElementById('progress-fill-bar').style.width = `${percent}%`;
    
    // Calculate speed and remaining duration
    const timeSpent = (Date.now() - transferStartTime) / 1000;
    if (timeSpent > 0.5) {
        const speed = completed / timeSpent; // Bytes per second
        document.getElementById('progress-speed').innerText = `${formatBytes(speed)}/s`;
        
        const bytesLeft = total - completed;
        const secondsLeft = Math.round(bytesLeft / speed);
        
        if (secondsLeft > 60) {
            const mins = Math.floor(secondsLeft / 60);
            const secs = secondsLeft % 60;
            document.getElementById('progress-remaining').innerText = `~${mins}m ${secs}s remaining`;
        } else {
            document.getElementById('progress-remaining').innerText = `~${secondsLeft}s remaining`;
        }
    }
}

function formatBytes(bytes, decimals = 2) {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const dm = decimals < 0 ? 0 : decimals;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
}

function copyMyAddress() {
    const email = document.getElementById('my-peer-email').innerText;
    navigator.clipboard.writeText(email).then(() => {
        showToast('Address copied to clipboard', 'success');
        
        const icon = document.getElementById('copy-icon');
        icon.className = 'fa-solid fa-check';
        icon.style.color = '#10b981';
        setTimeout(() => {
            icon.className = 'fa-regular fa-copy';
            icon.style.color = '';
        }, 1500);
    });
}

function showToast(message, type = 'info') {
    const toast = document.getElementById('notification-toast');
    const msg = document.getElementById('toast-message');
    const icon = document.getElementById('toast-icon');
    
    msg.innerText = message;
    toast.className = `notification-toast active ${type}`;
    
    if (type === 'success') icon.className = 'fa-solid fa-circle-check';
    else if (type === 'error') icon.className = 'fa-solid fa-triangle-exclamation';
    else icon.className = 'fa-solid fa-circle-info';
    
    setTimeout(() => {
        toast.classList.remove('active');
    }, 4000);
}

// Synthesis audio generators
let audioCtx = null;
function playCompletionBeep() {
    try {
        if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        
        // Play dual chime sequence
        osc.frequency.setValueAtTime(523.25, audioCtx.currentTime); // C5
        osc.frequency.setValueAtTime(659.25, audioCtx.currentTime + 0.15); // E5
        gain.gain.setValueAtTime(0.06, audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.5);
        
        osc.start();
        osc.stop(audioCtx.currentTime + 0.5);
    } catch(e) {}
}

function playIncomingRingBeep() {
    try {
        if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        
        const playBeep = (delay, freq) => {
            setTimeout(() => {
                if (document.getElementById('incoming-call-modal').classList.contains('active')) {
                    const osc = audioCtx.createOscillator();
                    const gain = audioCtx.createGain();
                    osc.connect(gain);
                    gain.connect(audioCtx.destination);
                    
                    osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
                    gain.gain.setValueAtTime(0.05, audioCtx.currentTime);
                    gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.5);
                    
                    osc.start();
                    osc.stop(audioCtx.currentTime + 0.5);
                }
            }, delay);
        };
        
        playBeep(0, 440.00); // A4
        playBeep(250, 554.37); // C#5
        
        setTimeout(() => {
            if (document.getElementById('incoming-call-modal').classList.contains('active')) {
                playIncomingRingBeep();
            }
        }, 2500);
    } catch(e) {}
}

// Drag & Drop file overlays handler
const dropZone = document.getElementById('drop-zone');
if (dropZone) {
    ['dragenter', 'dragover'].forEach(eventName => {
        dropZone.addEventListener(eventName, (e) => {
            e.preventDefault();
            dropZone.classList.add('dragover');
        }, false);
    });

    ['dragleave', 'drop'].forEach(eventName => {
        dropZone.addEventListener(eventName, (e) => {
            e.preventDefault();
            dropZone.classList.remove('dragover');
        }, false);
    });

    dropZone.addEventListener('drop', (e) => {
        const dt = e.dataTransfer;
        const files = dt.files;
        if (files.length > 0) {
            handleFileSelected({ target: { files: files } });
        }
    }, false);
}
