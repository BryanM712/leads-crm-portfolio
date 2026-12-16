// ===== LOGIN.JS — Unified Login & Password Reset =====
(function() {
  // Check if token exists and redirect
  const token = localStorage.getItem('crm_token');
  const user = localStorage.getItem('crm_user');
    if (token && user) {
      try {
        const u = JSON.parse(user);
        const isAdmin = u.rol === 'administrador' || u.rol_global === 'admin' || u.rol === 'admin' || u.rol_global === 'administrador' || u.role === 'admin';
        if (isAdmin) window.location.href = '/leads-admin';
        else if (u.rol === 'team_leader') window.location.href = '/leads-group';
        else window.location.href = '/leads-user';
        return;
      } catch (e) {}
    }

  // Password Login Handler
  document.getElementById('loginForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();

    const email = document.getElementById('email').value.trim();
    const password = document.getElementById('password').value;
    const btn = document.getElementById('loginBtn');
    const spinner = document.getElementById('loginSpinner');
    const btnText = document.getElementById('loginText');
    const errorEl = document.getElementById('loginError');

    if (!email || !password) {
      errorEl.textContent = 'Ingresa tu correo corporativo y contraseña.';
      errorEl.style.display = 'block';
      return;
    }

    btn.disabled = true;
    spinner.style.display = 'inline-block';
    btnText.textContent = 'Ingresando...';
    errorEl.style.display = 'none';

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Credenciales incorrectas');

      if (data.status === 'otp_required') {
        // Mostrar pantalla de OTP
        document.getElementById('otpEmail').value = data.email || email;
        document.getElementById('loginForm').style.display = 'none';
        document.getElementById('otpForm').style.display = 'block';
        
        // Show success message and verification input directly
        document.getElementById('otpSuccess').textContent = data.message;
        document.getElementById('otpSuccess').style.display = 'block';
        document.getElementById('otpCodeGroup').style.display = 'block';
        document.getElementById('otpRequestBtn').style.display = 'none';
        document.getElementById('otpVerifyBtn').style.display = 'block';
        iniciarVigenciaOtp();
        iniciarEsperaReenvio();
        
        btn.disabled = false;
        spinner.style.display = 'none';
        btnText.textContent = 'Iniciar Sesión';
        return;
      }

      localStorage.setItem('crm_token', data.token);
      localStorage.setItem('crm_user', JSON.stringify(data.user));

      // Auto redirect based on role
      window.location.href = data.redirect || '/leads-user';

    } catch (err) {
      errorEl.textContent = err.message;
      errorEl.style.display = 'block';
      btn.disabled = false;
      spinner.style.display = 'none';
      btnText.textContent = 'Iniciar Sesión';
    }
  });
})();

// Toggle OTP Mode
function toggleOtpMode(e) {
  if (e) e.preventDefault();
  const passForm = document.getElementById('loginForm');
  const otpForm = document.getElementById('otpForm');

  if (passForm.style.display === 'none') {
    passForm.style.display = 'block';
    otpForm.style.display = 'none';
  } else {
    passForm.style.display = 'none';
    otpForm.style.display = 'block';
  }
}

// Admin OTP Request
async function requestOtp() {
  const email = document.getElementById('otpEmail').value.trim();
  const errEl = document.getElementById('otpError');
  const succEl = document.getElementById('otpSuccess');
  const btn = document.getElementById('otpRequestBtn');

  if (!email) {
    errEl.textContent = 'Ingresa tu correo de administrador';
    errEl.style.display = 'block';
    return;
  }

  btn.disabled = true;
  errEl.style.display = 'none';
  succEl.style.display = 'none';

  try {
    const res = await fetch('/api/auth/request-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Error solicitando OTP');

    succEl.textContent = data.message;
    succEl.style.display = 'block';
    document.getElementById('otpCodeGroup').style.display = 'block';
    btn.style.display = 'none';
    document.getElementById('otpVerifyBtn').style.display = 'block';
    iniciarVigenciaOtp();
    iniciarEsperaReenvio();
  } catch (err) {
    errEl.textContent = err.message;
    errEl.style.display = 'block';
    btn.disabled = false;
  }
}

// Cuenta atrás de validez. El servidor guarda el código 10 minutos; sin esto,
// quien tarda en abrir el correo escribe uno caducado y recibe «código
// inválido», que suena a que se equivocó al teclear.
let _vigenciaTimer = null;

function iniciarVigenciaOtp(segundos = 600) {
  const el = document.getElementById('otpVigencia');
  if (!el) return;
  el.style.display = 'block';

  const verificar = document.getElementById('otpVerifyBtn');
  if (verificar) { verificar.disabled = false; verificar.style.opacity = '1'; }

  let restantes = segundos;

  const pintar = () => {
    if (restantes > 0) {
      const min = Math.floor(restantes / 60);
      const seg = String(restantes % 60).padStart(2, '0');
      // El último minuto en ámbar: es cuando conviene darse prisa
      el.style.color = restantes <= 60 ? 'var(--warning)' : 'var(--text-secondary)';
      el.textContent = `El código caduca en ${min}:${seg}`;
      restantes--;
    } else {
      clearInterval(_vigenciaTimer);
      _vigenciaTimer = null;
      el.style.color = 'var(--danger)';
      el.textContent = 'El código caducó. Pide uno nuevo para continuar.';

      // Verificar ya no puede funcionar. El reenvío sí, y se desbloquea aunque
      // quedara espera pendiente: a los 10 minutos el freno de 60 s sobra.
      if (verificar) { verificar.disabled = true; verificar.style.opacity = '0.55'; }
      liberarReenvio();
    }
  };

  clearInterval(_vigenciaTimer);
  pintar();
  _vigenciaTimer = setInterval(pintar, 1000);
}

function liberarReenvio() {
  clearInterval(_reenvioTimer);
  _reenvioTimer = null;
  const btn = document.getElementById('otpResendBtn');
  if (!btn) return;
  btn.style.display = 'block';
  btn.disabled = false;
  btn.style.opacity = '1';
  btn.textContent = 'Volver a enviar código';
}

// Reenvío de OTP con espera de 60 s. El bloqueo evita que un correo lento
// lleve a pedir códigos en cadena: cada solicitud invalida el anterior, así
// que reenviar sin freno hace que ninguno de los recibidos sirva.
let _reenvioTimer = null;

function iniciarEsperaReenvio(segundos = 60) {
  const btn = document.getElementById('otpResendBtn');
  if (!btn) return;
  btn.style.display = 'block';
  let restantes = segundos;

  const pintar = () => {
    if (restantes > 0) {
      btn.disabled = true;
      btn.style.opacity = '0.55';
      btn.textContent = `Volver a enviar código (${restantes}s)`;
      restantes--;
    } else {
      clearInterval(_reenvioTimer);
      _reenvioTimer = null;
      btn.disabled = false;
      btn.style.opacity = '1';
      btn.textContent = 'Volver a enviar código';
    }
  };

  clearInterval(_reenvioTimer);
  pintar();
  _reenvioTimer = setInterval(pintar, 1000);
}

async function resendOtp() {
  const email = document.getElementById('otpEmail').value.trim();
  const errEl = document.getElementById('otpError');
  const succEl = document.getElementById('otpSuccess');
  const btn = document.getElementById('otpResendBtn');
  if (!email || (btn && btn.disabled)) return;

  btn.disabled = true;
  errEl.style.display = 'none';

  try {
    const res = await fetch('/api/auth/request-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Error reenviando el código');

    succEl.textContent = 'Te enviamos un código nuevo. El anterior ya no sirve.';
    succEl.style.display = 'block';
    document.getElementById('otpCode').value = '';
    iniciarVigenciaOtp();
    iniciarEsperaReenvio();
  } catch (err) {
    errEl.textContent = err.message;
    errEl.style.display = 'block';
    btn.disabled = false;
    btn.style.opacity = '1';
  }
}

// Admin OTP Verify
async function verifyOtp() {
  const email = document.getElementById('otpEmail').value.trim();
  const otp = document.getElementById('otpCode').value.trim();
  const errEl = document.getElementById('otpError');

  if (!otp || otp.length < 6) {
    errEl.textContent = 'Ingresa el código de 6 dígitos enviado a tu correo';
    errEl.style.display = 'block';
    return;
  }

  try {
    const res = await fetch('/api/auth/verify-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, otp })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Código incorrecto');

    localStorage.setItem('crm_token', data.token);
    localStorage.setItem('crm_user', JSON.stringify(data.user));

    window.location.href = data.redirect || '/leads-admin';
  } catch (err) {
    errEl.textContent = err.message;
    errEl.style.display = 'block';
  }
}

// Password Reset Modal
function showForgotPassword(e) {
  if (e) e.preventDefault();
  document.getElementById('forgotModal').style.display = 'flex';
  document.getElementById('step1Reset').style.display = 'block';
  document.getElementById('step2Reset').style.display = 'none';
  document.getElementById('resetMsg').style.display = 'none';
}

async function requestResetCode() {
  const email = document.getElementById('resetEmail').value.trim();
  const msgEl = document.getElementById('resetMsg');
  const btn = document.getElementById('btnResetRequest');

  if (!email) {
    msgEl.textContent = 'Ingresa tu correo corporativo';
    msgEl.style.background = 'rgba(239,68,68,0.1)';
    msgEl.style.color = '#ef4444';
    msgEl.style.display = 'block';
    return;
  }

  btn.disabled = true;

  try {
    const res = await fetch('/api/auth/request-password-reset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email })
    });
    const data = await res.json();

    document.getElementById('step1Reset').style.display = 'none';
    document.getElementById('step2Reset').style.display = 'block';
    msgEl.style.display = 'none';
  } catch (err) {
    msgEl.textContent = err.message;
    msgEl.style.background = 'rgba(239,68,68,0.1)';
    msgEl.style.color = '#ef4444';
    msgEl.style.display = 'block';
    btn.disabled = false;
  }
}

async function confirmResetPassword() {
  const email = document.getElementById('resetEmail').value.trim();
  const code = document.getElementById('resetCode').value.trim();
  const new_password = document.getElementById('resetNewPass').value;
  const msgEl = document.getElementById('resetMsg');

  if (!code || !new_password) {
    msgEl.textContent = 'Ingresa el código y la nueva contraseña';
    msgEl.style.background = 'rgba(239,68,68,0.1)';
    msgEl.style.color = '#ef4444';
    msgEl.style.display = 'block';
    return;
  }

  try {
    const res = await fetch('/api/auth/confirm-password-reset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, code, new_password })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Error al restablecer contraseña');

    msgEl.textContent = data.message;
    msgEl.style.background = 'rgba(34,197,94,0.1)';
    msgEl.style.color = '#22c55e';
    msgEl.style.display = 'block';

    setTimeout(() => {
      closeModal('forgotModal');
    }, 2000);
  } catch (err) {
    msgEl.textContent = err.message;
    msgEl.style.background = 'rgba(239,68,68,0.1)';
    msgEl.style.color = '#ef4444';
    msgEl.style.display = 'block';
  }
}
