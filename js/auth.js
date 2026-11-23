// ============================================================
// Ganzon's POS — Authentication
// ============================================================

/* ------------------------------------------------------------
   1. USER STORAGE
------------------------------------------------------------ */
function getUsers() {
    try { return JSON.parse(localStorage.getItem('pos_users') || '[]'); }
    catch { return []; }
}
function saveUsers(users) { localStorage.setItem('pos_users', JSON.stringify(users)); }

function getCurrentUser() {
    try { return JSON.parse(localStorage.getItem('pos_current_user') || 'null'); }
    catch { return null; }
}
function setCurrentUser(user) { localStorage.setItem('pos_current_user', JSON.stringify(user)); }

/* ------------------------------------------------------------
   2. LOGIN & REGISTER HANDLERS
------------------------------------------------------------ */
document.addEventListener('DOMContentLoaded', function () {

    /* ----- LOGIN ----- */
    const loginForm = document.getElementById('loginForm');
    if (loginForm) {
        loginForm.addEventListener('submit', function (e) {
            e.preventDefault();

            const email = document.getElementById('loginEmail').value.trim().toLowerCase();
            const password = document.getElementById('loginPassword').value.trim();
            const rememberMe = document.getElementById('rememberMe')?.checked;

            if (!email || !password) return showToast('Please fill in all fields.', 'error');

            const user = getUsers().find(u =>
                u.email.toLowerCase() === email && u.password === password
            );

            if (!user) return showToast('Invalid email or password. Please try again.', 'error');

            setCurrentUser(user);
            if (rememberMe) localStorage.setItem('pos_remember', 'true');

            showToast('Welcome back, ' + user.name + '! 🎉', 'success');
            setTimeout(() => (window.location.href = 'dashboard.html'), 500);
        });
    }

    /* ----- REGISTER ----- */
    const registerForm = document.getElementById('registerForm');
    if (registerForm) {
        registerForm.addEventListener('submit', function (e) {
            e.preventDefault();

            const name     = document.getElementById('fullName').value.trim();
            const email    = document.getElementById('registerEmail').value.trim();
            const password = document.getElementById('registerPassword').value.trim();
            const confirm  = document.getElementById('confirmPassword').value.trim();
            const agree    = document.getElementById('agreeTerms').checked;

            if (!name || !email || !password || !confirm)
                return showToast('Please fill in all fields.', 'error');

            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
                return showToast('Please enter a valid email address.', 'error');

            if (password.length < 6)
                return showToast('Password must be at least 6 characters.', 'error');

            if (password !== confirm)
                return showToast('Passwords do not match.', 'error');

            if (!agree)
                return showToast('Please agree to the Terms & Conditions.', 'error');

            const users = getUsers();
            if (users.some(u => u.email.toLowerCase() === email.toLowerCase()))
                return showToast('This email is already registered. Please sign in.', 'error');

            const newUser = {
                id: Date.now(),
                name: name,
                email: email,
                password: password,
                createdAt: new Date().toISOString()
            };

            users.push(newUser);
            saveUsers(users);
            setCurrentUser(newUser);

            showToast('Account created successfully! 🎉', 'success');
            setTimeout(() => (window.location.href = 'dashboard.html'), 500);
        });
    }
});

/* ------------------------------------------------------------
   3. PASSWORD VISIBILITY TOGGLE
------------------------------------------------------------ */
function togglePassword(inputId, icon) {
    const input = document.getElementById(inputId);
    if (!input) return;
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    icon.classList.toggle('fa-eye', !show);
    icon.classList.toggle('fa-eye-slash', show);
}

/* ------------------------------------------------------------
   4. GOOGLE AUTH
    Implemented in js/google-auth.js
------------------------------------------------------------ */

/* ------------------------------------------------------------
   5. TOAST NOTIFICATIONS
------------------------------------------------------------ */
function showToast(message, type = 'info') {
    document.querySelectorAll('.toast-container').forEach(el => el.remove());

    const colors = { success: '#16a34a', error: '#dc2626', info: '#2563eb', warning: '#d97706' };
    const icons  = {
        success: 'fa-check-circle',
        error: 'fa-circle-exclamation',
        info: 'fa-circle-info',
        warning: 'fa-triangle-exclamation'
    };

    const container = document.createElement('div');
    container.className = 'toast-container';
    container.innerHTML = `
        <div class="toast" style="background:${colors[type] || '#334155'}">
            <i class="fas ${icons[type] || 'fa-circle-info'}"></i>
            <span>${message}</span>
            <button type="button" aria-label="Close">&times;</button>
        </div>`;
    container.querySelector('button').onclick = () => container.remove();
    document.body.appendChild(container);

    setTimeout(() => {
        container.classList.add('toast-out');
        setTimeout(() => container.remove(), 400);
    }, 4000);
}

/* ------------------------------------------------------------
   6. TOAST STYLES (INJECTED ONCE)
------------------------------------------------------------ */
(function injectToastStyles() {
    const style = document.createElement('style');
    style.textContent = `
        .toast-container {
            position: fixed; top: 20px; right: 20px; z-index: 99999;
            animation: toastIn .35s ease;
        }
        .toast-container.toast-out { animation: toastOut .35s ease forwards; }
        .toast {
            display: flex; align-items: center; gap: 12px;
            padding: 15px 22px; border-radius: 14px; color: #fff;
            font-family: 'Poppins', sans-serif; font-size: 14px; font-weight: 500;
            min-width: 280px; max-width: 440px;
            box-shadow: 0 18px 40px rgba(15, 23, 42, .25);
        }
        .toast i { font-size: 19px; }
        .toast button {
            margin-left: auto; background: none; border: none; color: #fff;
            font-size: 22px; line-height: 1; cursor: pointer;
            opacity: .75; transition: .2s;
        }
        .toast button:hover { opacity: 1; transform: scale(1.15); }
        @keyframes toastIn {
            from { opacity: 0; transform: translateX(120px); }
            to   { opacity: 1; transform: translateX(0); }
        }
        @keyframes toastOut {
            to { opacity: 0; transform: translateX(120px); }
        }
    `;
    document.head.appendChild(style);
})();

/* ------------------------------------------------------------
   7. ROUTE GUARD
------------------------------------------------------------ */
function checkAuth() {
    const user = getCurrentUser();
    const page = window.location.pathname.split('/').pop() || 'index.html';

    const publicPages    = ['index.html', 'register.html', ''];
    const protectedPages = [
        'dashboard.html', 'cashier.html', 'inventory.html',
        'sales.html', 'reports.html', 'customers.html', 'settings.html'
    ];

    // Not logged in → block protected pages
    if (protectedPages.includes(page) && !user) {
        window.location.href = 'index.html';
        return;
    }

    // Already logged in → skip login/register pages
    if (publicPages.includes(page) && user) {
        window.location.href = 'dashboard.html';
        return;
    }
}

checkAuth();