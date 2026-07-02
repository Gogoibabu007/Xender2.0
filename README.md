# GogoiShare - Premium P2P File & Video Sharing

GogoiShare is a high-end, serverless peer-to-peer (P2P) file sharing and synchronized cinema streaming application. It uses Google Identity Services for client-side authentication and PeerJS to negotiate direct browser-to-browser WebRTC connections. This allows transferring files of any size directly between users and streaming local video files in real time for co-watching.

---

## ⚡ Quick Start (Developer Mode)

To run the application locally on your computer with your existing Python installation:

1. **Launch the Web Server**:
   Double-click the **`start.bat`** file in the project folder, or open a terminal inside the project directory and run:
   ```cmd
   python -m http.server 8000
   ```
2. **Access the App**:
   Navigate to **[http://localhost:8000](http://localhost:8000)** in your web browser.
3. **Verify P2P Functions**:
   - Open two windows: **Window 1** (e.g. Chrome) and **Window 2** (e.g. Chrome Incognito or Firefox).
   - In both windows, click the **Developer Login** tab.
   - Login as `alice@gmail.com` in Window 1 and `bob@gmail.com` in Window 2.
   - In Alice's window, look at the **Connect to Peer** box on the left, type in `bob@gmail.com`, and click **Establish Connection**.
   - Within seconds, both screens will show a green **Connected** badge and unlock the main sharing workspace!

---

## 📂 Testing File Transfers & Video Previews
1. Select the **P2P File Share** tab.
2. Drag and drop any file (e.g., a photo or a video file) into the upload zone in Alice's window.
3. Click **Send File to Peer**.
4. Both users will see a real-time progress bar displaying speed (MB/s) and remaining time.
5. Once complete, Bob will see the file in his **Received Transfers** list.
   - Click **Save** to download the file directly to your disk.
   - Click **Preview** to render images or play video files directly inside GogoiShare's built-in media preview player!

---

## 🎬 Testing Live Cinema Co-Watching
1. Go to the **Live Cinema Stream** tab.
2. In Alice's window, click **Choose Local Video File** and select an MP4 movie file.
3. Click **Start Broadcast Session**. Alice's video screen will load the file and start playing.
4. On Bob's dashboard, an alert modal will ring: **"Cinema Stream Incoming: Alice has invited you to tune in"**.
5. Click **Tune In** (or click the green **Tune In Now** button in the tab).
6. Bob's screen will load the movie theater and start playing the video in real-time sync with Alice's player.
7. Any play, pause, or time-scrub seeking action taken by Alice (the Host) will automatically synchronize Bob's player!

---

## 🔑 Setting up Google Authentication
To secure GogoiShare so only registered Google users can sign in:

1. Create a project in the [Google Cloud Console](https://console.cloud.google.com/).
2. Setup your **OAuth consent screen** (User Type: External) and add the necessary developer support emails.
3. Go to **Credentials** -> Click **+ Create Credentials** -> Select **OAuth client ID**.
4. Choose **Web Application** as application type.
5. In **Authorized JavaScript origins**, add `http://localhost:8000`.
6. Click **Create** and copy your **Client ID**.
7. In the GogoiShare login page, enter this Client ID under the Google Client ID field and click **Apply Client ID**.
8. Now you can sign in with your official Google Account!
