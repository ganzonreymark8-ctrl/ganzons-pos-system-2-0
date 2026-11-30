// ============================================================
// Ganzon's POS — Google Sign-In (Google Identity Services)
// ============================================================
// ------------------------------------------------------------
// ONE-TIME SETUP (about 5 minutes)
//
//   1. Go to https://console.cloud.google.com/ and create a project.
//   2. APIs & Services → OAuth consent screen:
//        - User type: External
//        - Fill in the app name, support email, and developer email
//        - Add your Gmail under "Test users" (while in Testing mode)
//   3. APIs & Services → Credentials → Create Credentials →
//        OAuth client ID → Application type: Web application
//   4. Under "Authorized JavaScript origins" add:
//        http://localhost:8000
//        http://127.0.0.1:8000
//      (add your real domain later, e.g. https://pos.yourstore.com)
//   5. Copy the generated Client ID (it ends with
//      ".apps.googleusercontent.com") and paste it below.
//
//   6. The site MUST be opened over http://, not by double-clicking
//      the HTML file (file:// has no valid origin for Google OAuth).
//      Start a local server from the project folder:
//        python -m http.server 8000
//      or, if you have Node.js:
//        npx serve -l 8000
//      Then open http://localhost:8000/index.html
//
// You can also set the Client ID at runtime without editing this
// file, by storing it in localStorage under "pos_google_client_id".
// ------------------------------------------------------------

const GOOGLE_CLIENT_ID = '238992492832-o0e6nivtrnlo3samq26sv7hp5um0duf8.apps.googleusercontent.com';

const GOOGLE_USERINFO_URL = 'https://www.googleapis.com/oauth2/v3/userinfo';

let googleTokenClient = null;
let pendingGoogleMode = 'login';


/* ------------------------------------------------------------
   1. CONFIG
------------------------------------------------------------ */
function getGoogleClientId() {
    const override = localStorage.getItem('pos_google_client_id');
    return (override && override.trim()) || GOOGLE_CLIENT_ID;
}

function isGoogleConfigured() {
    const id = getGoogleClientId();
    return Boolean(id)
        && !id.startsWith('YOUR_')
        && id.endsWith('.apps.googleusercontent.com');
}

function isOpenedAsFile() {
    return location.protocol === 'file:';
}


/* ------------------------------------------------------------
   2. INITIALISE THE GOOGLE CLIENT
------------------------------------------------------------ */
function initGoogleAuth() {
    if (!window.google || !google.accounts || !google.accounts.oauth2) return;
    if (!isGoogleConfigured()) return;

    googleTokenClient = google.accounts.oauth2.initTokenClient({
        client_id: getGoogleClientId(),
        scope: 'openid email profile',
        callback: handleGoogleToken,
        error_callback: function (err) {
            const reason = err && err.type === 'popup_closed'
                ? 'The sign-in window was closed before finishing.'
                : (err && err.type === 'popup_blocked'
                    ? 'Your browser blocked the popup. Please allow popups for this site.'
                    : 'Please try again.');
            showToast('Google sign-in failed. ' + reason, 'error');
        }
    });
}


/* ------------------------------------------------------------
   3. PUBLIC BUTTON HANDLERS (called from index.html / register.html)
------------------------------------------------------------ */
function loginWithGoogle() {
    startGoogleSignIn('login');
}

function registerWithGoogle() {
    startGoogleSignIn('register');
}

function startGoogleSignIn(mode) {
    if (isOpenedAsFile()) {
        return showToast(
            'Google sign-in needs a web server. Run "python -m http.server 8000" in the project folder and open http://localhost:8000/index.html',
            'warning'
        );
    }

    if (!isGoogleConfigured()) {
        return showToast(
            'Google sign-in is not set up yet. Paste your Google Client ID into js/google-auth.js (see the setup steps at the top of that file).',
            'warning'
        );
    }

    if (!window.google || !google.accounts || !google.accounts.oauth2) {
        return showToast('Google sign-in is still loading. Please try again in a moment.', 'info');
    }

    if (!googleTokenClient) initGoogleAuth();
    if (!googleTokenClient) {
        return showToast('Could not start Google sign-in. Check your internet connection.', 'error');
    }

    pendingGoogleMode = mode;
    googleTokenClient.requestAccessToken({ prompt: 'select_account' });
}


/* ------------------------------------------------------------
   4. GOOGLE CALLBACK
------------------------------------------------------------ */
async function handleGoogleToken(response) {
    if (!response || !response.access_token) return;

    try {
        const res = await fetch(GOOGLE_USERINFO_URL, {
            headers: { Authorization: 'Bearer ' + response.access_token }
        });
        if (!res.ok) throw new Error('Could not read your Google profile.');

        const profile = await res.json();
        if (!profile.email) throw new Error('Your Google account did not share an email address.');

        completeGoogleSignIn(profile);
    } catch (err) {
        showToast(err.message || 'Google sign-in failed.', 'error');
    }
}


/* ------------------------------------------------------------
   5. MAP THE GOOGLE PROFILE TO A LOCAL POS ACCOUNT
------------------------------------------------------------ */
function completeGoogleSignIn(profile) {
    const email = String(profile.email).trim().toLowerCase();
    const users = getUsers();

    let user = users.find(u => u.email && String(u.email).toLowerCase() === email);

    if (!user) {
        // No local account yet. On the login page, ask the user to register
        // first; on the register page, create the account.
        if (pendingGoogleMode === 'login') {
            showToast('No account found for ' + email + '. Please create one first.', 'error');
            return;
        }

        user = {
            id: Date.now(),
            name: profile.name || email.split('@')[0],
            email: email,
            password: null,               // Google accounts have no POS password
            provider: 'google',
            googleId: profile.sub || '',
            avatar: profile.picture || '',
            createdAt: new Date().toISOString()
        };

        users.push(user);
        saveUsers(users);
        showToast('Account created with Google! 🎉', 'success');
    } else {
        user.provider = user.provider || 'google';
        user.avatar = profile.picture || user.avatar || '';
        saveUsers(users);
        showToast('Welcome back, ' + user.name + '! 🎉', 'success');
    }

    setCurrentUser(user);
    localStorage.setItem('pos_remember', 'true');

    setTimeout(() => (window.location.href = 'dashboard.html'), 500);
}


/* ------------------------------------------------------------
   6. INIT
------------------------------------------------------------ */
document.addEventListener('DOMContentLoaded', initGoogleAuth);