// ================================================================
// GDRIVE.JS — Google Drive Cloud Sync for CashBook Pro
// ================================================================
// HOW IT WORKS:
//   1. User enters their Google OAuth Client ID once (in Settings)
//   2. Clicking "Connect Google Drive" opens Google login popup
//   3. After login, data auto-syncs to Drive every time it changes
//   4. On startup, we compare Drive timestamp vs local — load whichest
//
// SETUP (one-time, 3 minutes):
//   1. Go to https://console.cloud.google.com
//   2. Create a new project (e.g. "CashBook Pro")
//   3. APIs & Services → Enable APIs → search "Google Drive API" → Enable
//   4. APIs & Services → Credentials → Create Credentials → OAuth Client ID
//   5. Application type: Web Application
//   6. Authorized JavaScript origins: http://localhost:54321
//   7. Copy the Client ID → paste in CashBook Settings → Google Drive
// ================================================================

const GDrive = {
  // ── Config ──────────────────────────────────────────────────────
  CLIENT_ID:    '',         // set by user in settings
  SCOPES:       'https://www.googleapis.com/auth/drive.file',
  DRIVE_API:    'https://www.googleapis.com/drive/v3',
  UPLOAD_API:   'https://www.googleapis.com/upload/drive/v3',
  FILE_NAME:    'cashbook_pro_data.json',

  // ── State ───────────────────────────────────────────────────────
  _token:       null,
  _fileId:      null,
  _connected:   false,
  _syncing:     false,
  _syncTimer:   null,
  _lastCloudSave: null,
  _tokenClient: null,

  // ────────────────────────────────────────────────────────────────
  // INIT — load saved Client ID and token
  // ────────────────────────────────────────────────────────────────
  init() {
    this.CLIENT_ID = localStorage.getItem('gdrive_client_id') || '';
    this._fileId   = localStorage.getItem('gdrive_file_id')   || null;
    const savedToken = localStorage.getItem('gdrive_token');
    if (savedToken) {
      try { this._token = JSON.parse(savedToken); } catch(e) {}
    }
    // If token looks alive (within 1h), mark connected
    if (this._token && this._token.savedAt) {
      const age = Date.now() - new Date(this._token.savedAt).getTime();
      if (age < 3500 * 1000) {
        this._connected = true;
      } else {
        // Token expired - try to reconnect silently if we have Client ID
        if (this.CLIENT_ID) setTimeout(() => this.connect(true), 2000);
      }
    } else if (this.CLIENT_ID) {
      // No token but have ID - try silent connect
      setTimeout(() => this.connect(true), 2000);
    }
    this._updateUI();
  },

  // ────────────────────────────────────────────────────────────────
  // CONNECT — open Google login popup
  // ────────────────────────────────────────────────────────────────
  async connect(silent = false) {
    if (!this.CLIENT_ID) {
      if (!silent) {
        showToast('Enter your Google OAuth Client ID in Settings first.', 'error');
        if (typeof navigateTo === 'function') navigateTo('settings');
      }
      return;
    }
    if (typeof google === 'undefined') {
      if (!silent) showToast('Google library not loaded. Check internet connection.', 'error');
      return;
    }
    try {
      await this._requestToken(silent);
    } catch(e) {
      if (!silent) showToast('Google Drive connect failed: ' + e.message, 'error');
    }
  },

  _requestToken(silent = false) {
    return new Promise((resolve, reject) => {
      try {
        if (!this._tokenClient) {
          this._tokenClient = google.accounts.oauth2.initTokenClient({
            client_id: this.CLIENT_ID,
            scope: this.SCOPES,
            callback: async (resp) => {
              if (resp.error) { reject(new Error(resp.error)); return; }
              this._token = {
                access_token: resp.access_token,
                savedAt: new Date().toISOString(),
                expires_in: resp.expires_in || 3600
              };
              localStorage.setItem('gdrive_token', JSON.stringify(this._token));
              this._connected = true;
              this._updateUI();
              if (!silent) showToast('✅ Google Drive connected!', 'success');
              // Immediately try to sync
              await this.syncOnConnect(silent);
              resolve();
            },
            error_callback: (e) => reject(new Error(e.type))
          });
        }
        this._tokenClient.requestAccessToken({ prompt: silent ? '' : 'consent' });
      } catch(e) { reject(e); }
    });
  },

  // ────────────────────────────────────────────────────────────────
  // SYNC ON CONNECT — compare Drive vs local, load newer
  // ────────────────────────────────────────────────────────────────
  async syncOnConnect(silent = false) {
    try {
      const driveData = await this._downloadFromDrive();
      if (driveData) {
        const driveTime  = new Date(driveData.__savedAt__ || 0).getTime();
        const localKeys = Object.keys(localStorage).filter(k => k.startsWith('c_') || k === '__companies__').length;
        const cloudKeys = Object.keys(driveData).filter(k => k.startsWith('c_') || k === '__companies__').length;

        if (driveTime > localTime && driveData.__companies__) {
          // Safety: Don't restore if cloud file is suspiciously smaller than local
          if (localKeys > 10 && cloudKeys < (localKeys * 0.5)) {
            console.warn('GDrive sync blocked: Cloud file is significantly smaller than local data.');
            return;
          }
          
          // Drive is NEWER — restore from Drive
          let restored = 0;
          for (const [key, value] of Object.entries(driveData)) {
            if (key.startsWith('__meta')) continue;
            try { localStorage.setItem(key, value); restored++; } catch(e) {}
          }
          if (!silent) showToast(`☁️ Restored ${restored} keys from Google Drive!`, 'success');
          if (typeof renderCompanySelector === 'function') {
            renderCompanySelector();
            if (typeof renderCurrentPage === 'function') renderCurrentPage();
          }
        } else {
          // Local is NEWER or equal — upload to Drive
          await this.upload();
        }
      } else {
        // No file on Drive yet — upload current data
        await this.upload();
      }
    } catch(e) {
      console.warn('GDrive syncOnConnect failed:', e.message);
    }
  },

  // ────────────────────────────────────────────────────────────────
  // UPLOAD — save all localStorage to Drive
  // ────────────────────────────────────────────────────────────────
  async upload() {
    if (!this._connected || !this._token) return false;
    if (this._syncing) return false;
    this._syncing = true;

    try {
      const allData = {};
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        allData[k] = localStorage.getItem(k);
      }
      allData.__savedAt__  = new Date().toISOString();
      allData.__version__  = '3.0';
      allData.__appName__  = 'CashBook Pro';

      // Track local save time
      localStorage.setItem('__lastSaveTime__', allData.__savedAt__);

      const body = JSON.stringify(allData);
      const blob = new Blob([body], { type: 'application/json' });

      if (this._fileId) {
        // Update existing file
        await this._patchFile(this._fileId, blob);
      } else {
        // Create new file (search first to avoid duplicates)
        const existingId = await this._findFile();
        if (existingId) {
          this._fileId = existingId;
          localStorage.setItem('gdrive_file_id', existingId);
          await this._patchFile(existingId, blob);
        } else {
          const newId = await this._createFile(blob);
          this._fileId = newId;
          localStorage.setItem('gdrive_file_id', newId);
        }
      }

      this._lastCloudSave = new Date();
      this._updateUI();
      return true;
    } catch(e) {
      if (e.status === 401) {
        // Token expired — try one silent reconnect and retry upload
        this._connected = false;
        await this.connect(true); 
        if (this._connected) return await this.upload(); // retry once
      }
      console.warn('GDrive upload failed:', e.message || e);
      return false;
    } finally {
      this._syncing = false;
    }
  },

  // Schedule debounced upload (called on every DB write)
  scheduleSave() {
    if (!this._connected) return;
    if (this._syncTimer) clearTimeout(this._syncTimer);
    this._syncTimer = setTimeout(() => {
      this.upload();
      this._syncTimer = null;
    }, 5000); // 5s after last write
  },

  // ────────────────────────────────────────────────────────────────
  // DOWNLOAD — fetch data from Drive
  // ────────────────────────────────────────────────────────────────
  async download() {
    if (!this._connected || !this._token) return null;
    try {
      return await this._downloadFromDrive();
    } catch(e) {
      console.warn('GDrive download failed:', e.message);
      return null;
    }
  },

  async _downloadFromDrive() {
    const fileId = this._fileId || await this._findFile();
    if (!fileId) return null;
    if (!this._fileId) {
      this._fileId = fileId;
      localStorage.setItem('gdrive_file_id', fileId);
    }
    const res = await fetch(`${this.DRIVE_API}/files/${fileId}?alt=media`, {
      headers: { 'Authorization': 'Bearer ' + this._token.access_token }
    });
    if (!res.ok) throw { status: res.status, message: 'Download failed: ' + res.status };
    return await res.json();
  },

  // ────────────────────────────────────────────────────────────────
  // DRIVE REST HELPERS
  // ────────────────────────────────────────────────────────────────
  async _findFile() {
    const q = encodeURIComponent(`name='${this.FILE_NAME}' and trashed=false`);
    const res = await fetch(`${this.DRIVE_API}/files?q=${q}&fields=files(id,name,modifiedTime)&spaces=drive`, {
      headers: { 'Authorization': 'Bearer ' + this._token.access_token }
    });
    if (!res.ok) throw { status: res.status };
    const data = await res.json();
    return data.files?.[0]?.id || null;
  },

  async _createFile(blob) {
    const meta = JSON.stringify({ name: this.FILE_NAME, mimeType: 'application/json' });
    const form = new FormData();
    form.append('metadata', new Blob([meta], { type: 'application/json' }));
    form.append('file', blob);
    const res = await fetch(`${this.UPLOAD_API}/files?uploadType=multipart&fields=id`, {
      method: 'POST',
      headers: { 'Authorization': 'Bearer ' + this._token.access_token },
      body: form
    });
    if (!res.ok) throw { status: res.status };
    const data = await res.json();
    return data.id;
  },

  async _patchFile(fileId, blob) {
    const res = await fetch(`${this.UPLOAD_API}/files/${fileId}?uploadType=media`, {
      method: 'PATCH',
      headers: {
        'Authorization': 'Bearer ' + this._token.access_token,
        'Content-Type': 'application/json'
      },
      body: blob
    });
    if (!res.ok) throw { status: res.status };
  },

  // ────────────────────────────────────────────────────────────────
  // DISCONNECT
  // ────────────────────────────────────────────────────────────────
  disconnect() {
    if (this._token && typeof google !== 'undefined') {
      try { google.accounts.oauth2.revoke(this._token.access_token); } catch(e) {}
    }
    this._token = null; this._connected = false; this._fileId = null;
    localStorage.removeItem('gdrive_token');
    localStorage.removeItem('gdrive_file_id');
    this._updateUI();
    showToast('Google Drive disconnected.', 'success');
  },

  // Save Client ID from settings form
  saveClientId(id) {
    this.CLIENT_ID = id.trim();
    localStorage.setItem('gdrive_client_id', this.CLIENT_ID);
    this._tokenClient = null; // force re-init with new ID
    showToast('Client ID saved. Click "Connect Google Drive" to link your account.', 'success');
  },

  // ────────────────────────────────────────────────────────────────
  // UI STATUS
  // ────────────────────────────────────────────────────────────────
  _updateUI() {
    const el = document.getElementById('gdriveStatus');
    if (!el) return;
    if (this._connected && this._lastCloudSave) {
      const t = this._lastCloudSave;
      el.innerHTML = `<span style="color:#059669;">☁️ Drive ${t.getHours().toString().padStart(2,'0')}:${t.getMinutes().toString().padStart(2,'0')}</span>`;
    } else if (this._connected) {
      el.innerHTML = `<span style="color:#059669;">☁️ Drive ✓</span>`;
    } else if (this.CLIENT_ID) {
      el.innerHTML = `<span style="color:#d97706;cursor:pointer;" onclick="GDrive.connect()">☁️ Drive — tap to connect</span>`;
    } else {
      el.innerHTML = `<span style="color:#94a3b8;">☁️ Drive not set up</span>`;
    }
  },

  // Status string for settings page
  statusText() {
    if (this._connected && this._lastCloudSave) return `✅ Connected — last synced ${this._lastCloudSave.toLocaleTimeString()}`;
    if (this._connected) return '✅ Connected';
    if (this.CLIENT_ID) return '⚠️ Client ID set but not connected';
    return '❌ Not configured';
  }
};
