const GOOGLE_DRIVE_URL = 'https://script.google.com/macros/s/AKfycbx-eYAcCOnkS6Tz5I14zAPcZo0MxpAfbANKbY6H87GGN5ezSAfqRLi4uD0VvxTryeEE/exec';

document.addEventListener('DOMContentLoaded', async () => {
  const LOCAL_BACKUP_KEY = '2mas2manos_cache_local';
  const SECRET_KEY_STORAGE = '2mas2manos_pin_acceso';

  // ================= 1. CONTROL DE ACCESO =================
  let accessKey = localStorage.getItem(SECRET_KEY_STORAGE);
  if (!accessKey) {
    accessKey = prompt('🔒 Introduce la clave de acceso de la clínica 2 MAS 2 MANOS:');
    if (!accessKey || !accessKey.trim()) {
      document.body.innerHTML = '<div style="padding:40px;font-family:sans-serif;text-align:center;"><h2>🔒 Acceso restringido</h2><p>Recarga la página e introduce la clave correcta.</p></div>';
      return;
    }
    accessKey = accessKey.trim();
    localStorage.setItem(SECRET_KEY_STORAGE, accessKey);
  }

  let patients = JSON.parse(localStorage.getItem(LOCAL_BACKUP_KEY)) || [];
  let currentPatientId = null;
  let activeBodyColor = '#dc2626';
  let activeStamp = null; // Para sellos clínicos rápidos
  let bodyMarkers = [];
  let currentSessions = []; // Historial de sesiones del paciente actual
  let isClientSignMode = false; // Modo firma en mostrador

  // ================= 2. ESTILOS DE IMPRESIÓN PDF LIMPIO (2 PÁGINAS) =================
  const printStyle = document.createElement('style');
  printStyle.textContent = `
    @media print {
      @page { size: A4 portrait; margin: 10mm; }
      body { background: #fff !important; }
      aside, .sidebar, .top-actions, .tabs-nav, #btn-open-scanner, #kiosk-banner { display: none !important; }
      .main-content, main, #patient-form { width: 100% !important; max-width: 100% !important; margin: 0 !important; padding: 0 !important; box-shadow: none !important; }
      .tab-panel { display: block !important; opacity: 1 !important; visibility: visible !important; }
      #tab-cara1 { page-break-after: always; break-after: page; }
      #tab-cara2 { page-break-before: always; break-before: page; }
      input, textarea, select { border: 1px solid #cbd5e1 !important; background: #fff !important; }
      .no-print { display: none !important; }
    }
  `;
  document.head.appendChild(printStyle);

  // ================= REFERENCIAS DOM =================
  const patientListEl = document.getElementById('patient-list');
  const patientCountEl = document.getElementById('patient-count');
  const searchInput = document.getElementById('search-input');
  const form = document.getElementById('patient-form');
  const saveStatus = document.getElementById('save-status');

  // Campos Cara 1
  const fieldId = document.getElementById('patient-id');
  const fieldNombre = document.getElementById('nombre');
  const fieldFecha = document.getElementById('fecha');
  const fieldEdad = document.getElementById('edad');
  const fieldEmail = document.getElementById('email');
  const fieldTelefono = document.getElementById('telefono');
  const fieldMotivo = document.getElementById('motivo');
  const fieldAnamnesis = document.getElementById('anamnesis');
  const fieldDiagnostico = document.getElementById('diagnostico');
  const fieldTratamiento = document.getElementById('tratamiento');
  const fieldPruebas = document.getElementById('pruebas');
  const fieldContraOtroTexto = document.getElementById('contra-otro-texto');
  const fieldObservaciones = document.getElementById('observaciones');

  // Campos Cara 2 (LOPD)
  const fieldLopdNombre = document.getElementById('lopd-nombre');
  const fieldLopdDni = document.getElementById('lopd-dni');
  const fieldLopdLugar = document.getElementById('lopd-lugar');
  const fieldLopdDia = document.getElementById('lopd-dia');
  const fieldLopdMes = document.getElementById('lopd-mes');
  const fieldLopdAnio = document.getElementById('lopd-anio');

  // ================= 3. UTILIDADES DE VALIDACIÓN (DNI, TEL, EMAIL, CP, EDAD) =================
  function validateSpanishDNI(dniRaw) {
    if (!dniRaw) return { valid: null, msg: '' };
    const dni = dniRaw.toUpperCase().replace(/[\s-]/g, '');
    const dniRegex = /^[XYZ]?\d{7,8}[A-Z]$/;
    if (!dniRegex.test(dni)) {
      return { valid: false, msg: '❌ Formato inválido (8 números y letra)' };
    }
    let numStr = dni.slice(0, -1)
      .replace(/^X/, '0')
      .replace(/^Y/, '1')
      .replace(/^Z/, '2');
    const letter = dni.slice(-1);
    const validLetters = 'TRWAGMYFPDXBNJZSQVHLCKE';
    const expectedLetter = validLetters[parseInt(numStr, 10) % 23];
    if (letter !== expectedLetter) {
      return { valid: false, msg: `❌ Letra incorrecta (debería ser ${expectedLetter})` };
    }
    return { valid: true, msg: '✅ DNI/NIE válido' };
  }

  function formatAndValidatePhone(phoneRaw) {
    const digits = phoneRaw.replace(/\D/g, '');
    if (!digits) return { formatted: '', valid: null, msg: '' };
    const formatted = digits.replace(/(\d{3})(\d{3})(\d{3})/, '$1 $2 $3').trim();
    const isValid = /^[6789]\d{8}$/.test(digits);
    return {
      formatted,
      valid: isValid,
      msg: isValid ? '✅ Teléfono válido' : '❌ Debe tener 9 dígitos y empezar por 6, 7, 8 o 9'
    };
  }

  function calculateAgeFromBirthdate(birthStr) {
    if (!birthStr) return '';
    // Si ya es un número suelto antiguo (ej. "45"), lo devuelve tal cual
    if (/^\d{1,3}$/.test(birthStr.trim())) return `${birthStr.trim()} años`;
    const birth = new Date(birthStr);
    if (isNaN(birth.getTime())) return '';
    const today = new Date();
    let age = today.getFullYear() - birth.getFullYear();
    const m = today.getMonth() - birth.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) age--;
    return age >= 0 ? `${age} años` : '';
  }


  function checkDuplicatePatient(dniVal, phoneVal) {
    const cleanDni = (dniVal || '').toUpperCase().replace(/[\s-]/g, '');
    const cleanPhone = (phoneVal || '').replace(/\D/g, '');
    if (!cleanDni && !cleanPhone) return null;

    return patients.find((p) => {
      if (p.id === currentPatientId) return false;
      const pDni = (p.lopdDni || '').toUpperCase().replace(/[\s-]/g, '');
      const pPhone = (p.telefono || '').replace(/\D/g, '');
      return (cleanDni && pDni === cleanDni) || (cleanPhone && pPhone === cleanPhone);
    });
  }

  // Crear etiquetas visuales de feedback debajo de DNI, Teléfono, Email y Edad
  function attachHelperBadge(inputEl, id) {
    if (!inputEl || !inputEl.parentNode) return null;
    const badge = document.createElement('div');
    badge.id = id;
    badge.style.cssText = 'font-size:12px;margin-top:4px;font-weight:600;min-height:16px;';
    inputEl.parentNode.appendChild(badge);
    return badge;
  }

  const dniBadge = attachHelperBadge(fieldLopdDni, 'dni-validation-badge');
  const phoneBadge = attachHelperBadge(fieldTelefono, 'phone-validation-badge');
  const emailBadge = attachHelperBadge(fieldEmail, 'email-validation-badge');
  const duplicateBanner = document.createElement('div');
  duplicateBanner.style.cssText = 'display:none;background:#fef3c7;border:1px solid #f59e0b;color:#92400e;padding:10px 14px;border-radius:8px;margin-bottom:12px;font-size:13px;font-weight:600;';
  if (form) form.insertBefore(duplicateBanner, form.firstChild);

  // Transformar campo Edad para soportar Fecha de Nacimiento + cálculo automático de años
  let birthDateInput = null;
  if (fieldEdad && fieldEdad.parentNode) {
    const wrapper = document.createElement('div');
    wrapper.style.cssText = 'display:flex;gap:6px;align-items:center;';
    birthDateInput = document.createElement('input');
    birthDateInput.type = 'date';
    birthDateInput.title = 'Fecha de nacimiento';
    birthDateInput.style.cssText = 'flex:1;padding:8px;border:1px solid #cbd5e1;border-radius:6px;font-size:13px;';

    fieldEdad.readOnly = true;
    fieldEdad.placeholder = 'Edad auto';
    fieldEdad.style.width = '85px';
    fieldEdad.style.background = '#f8fafc';

    fieldEdad.parentNode.insertBefore(wrapper, fieldEdad);
    wrapper.appendChild(birthDateInput);
    wrapper.appendChild(fieldEdad);

    birthDateInput.addEventListener('change', () => {
      fieldEdad.value = calculateAgeFromBirthdate(birthDateInput.value);
    });
  }

  // Eventos de validación en tiempo real
  if (fieldLopdDni) {
    fieldLopdDni.addEventListener('input', () => {
      const res = validateSpanishDNI(fieldLopdDni.value);
      if (dniBadge) {
        dniBadge.textContent = res.msg;
        dniBadge.style.color = res.valid ? '#16a34a' : '#dc2626';
      }
      const dup = checkDuplicatePatient(fieldLopdDni.value, fieldTelefono.value);
      if (dup) {
        duplicateBanner.style.display = 'block';
        duplicateBanner.innerHTML = `⚠️ Ya existe una ficha registrada con estos datos: <strong>${dup.nombre}</strong>. <button type="button" id="btn-open-dup" style="margin-left:8px;padding:3px 8px;background:#d97706;color:#fff;border:none;border-radius:5px;cursor:pointer;">Abrir su ficha</button>`;
        document.getElementById('btn-open-dup').onclick = () => loadPatient(dup.id);
      } else {
        duplicateBanner.style.display = 'none';
      }
    });
  }

  if (fieldTelefono) {
    fieldTelefono.addEventListener('blur', () => {
      const res = formatAndValidatePhone(fieldTelefono.value);
      if (res.formatted) fieldTelefono.value = res.formatted;
      if (phoneBadge) {
        phoneBadge.textContent = res.msg;
        phoneBadge.style.color = res.valid ? '#16a34a' : '#dc2626';
      }
      const dup = checkDuplicatePatient(fieldLopdDni.value, fieldTelefono.value);
      if (dup) {
        duplicateBanner.style.display = 'block';
        duplicateBanner.innerHTML = `⚠️ Ya existe un paciente con este teléfono: <strong>${dup.nombre}</strong>. <button type="button" id="btn-open-dup" style="margin-left:8px;padding:3px 8px;background:#d97706;color:#fff;border:none;border-radius:5px;cursor:pointer;">Abrir su ficha</button>`;
        document.getElementById('btn-open-dup').onclick = () => loadPatient(dup.id);
      } else {
        duplicateBanner.style.display = 'none';
      }
    });
  }

  if (fieldEmail) {
    fieldEmail.addEventListener('blur', () => {
      const val = fieldEmail.value.trim();
      if (!val) {
        if (emailBadge) emailBadge.textContent = '';
        return;
      }
      const isValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val);
      if (emailBadge) {
        emailBadge.textContent = isValid ? '✅ Email válido' : '❌ Revisa el formato del correo';
        emailBadge.style.color = isValid ? '#16a34a' : '#dc2626';
      }
    });
  }


  // ================= 4. BOTONES SUPERIORES Y LATERALES (ESCÁNER, MOSTRADOR, EMAIL, BLOQUEO) =================
  const btnNewPatient = document.getElementById('btn-new-patient');
  const btnScanOpen = document.createElement('button');
  btnScanOpen.type = 'button';
  btnScanOpen.id = 'btn-open-scanner';
  btnScanOpen.innerHTML = '📷 Escanear Ficha en Papel';
  btnScanOpen.style.cssText = 'width:100%;padding:10px 12px;margin-top:8px;background:#0284c7;color:#fff;border:none;border-radius:8px;font-weight:600;font-size:14px;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:6px;';
  if (btnNewPatient && btnNewPatient.parentNode) {
    btnNewPatient.parentNode.insertBefore(btnScanOpen, btnNewPatient.nextSibling);
  }

  const btnDelete = document.getElementById('btn-delete');
  if (btnDelete && btnDelete.parentNode) {
    // Botón Modo Firma en Mostrador (Bloquea navegación para pasar la tablet al cliente)
    const btnClientSign = document.createElement('button');
    btnClientSign.type = 'button';
    btnClientSign.className = 'no-print';
    btnClientSign.innerHTML = '✍️ Firma Cliente';
    btnClientSign.title = 'Poner pantalla bloqueada en LOPD para que firme el paciente';
    btnClientSign.style.cssText = 'padding:8px 12px;background:#7c3aed;color:#fff;border:none;border-radius:6px;font-weight:600;cursor:pointer;margin-left:6px;';
    btnClientSign.addEventListener('click', enterClientSignMode);
    btnDelete.parentNode.appendChild(btnClientSign);

    // Botón Bloquear Sesión
    const btnLock = document.createElement('button');
    btnLock.type = 'button';
    btnLock.className = 'no-print';
    btnLock.innerHTML = '🔒 Bloquear';
    btnLock.style.cssText = 'padding:8px 12px;background:#475569;color:#fff;border:none;border-radius:6px;font-weight:600;cursor:pointer;margin-left:6px;';
    btnLock.addEventListener('click', () => {
      localStorage.removeItem(SECRET_KEY_STORAGE);
      localStorage.removeItem(LOCAL_BACKUP_KEY);
      location.reload();
    });
    btnDelete.parentNode.appendChild(btnLock);
  }

  // Botón enviar LOPD por email en Cara 2
  const tabCara2 = document.getElementById('tab-cara2');
  if (tabCara2) {
    const emailLopdBar = document.createElement('div');
    emailLopdBar.className = 'no-print';
    emailLopdBar.style.cssText = 'margin-top:16px;padding:12px;background:#f1f5f9;border-radius:8px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;';
    emailLopdBar.innerHTML = `
      <span style="font-size:13px;color:#334155;">¿El paciente solicita copia de su consentimiento firmado?</span>
      <button type="button" id="btn-send-lopd-email" style="padding:8px 14px;background:#0284c7;color:#fff;border:none;border-radius:6px;font-weight:600;cursor:pointer;font-size:13px;">✉️ Enviar copia LOPD por Email</button>
    `;
    tabCara2.appendChild(emailLopdBar);

    document.getElementById('btn-send-lopd-email').addEventListener('click', async () => {
      const emailDestino = fieldEmail.value.trim();
      if (!emailDestino) {
        alert('Introduce primero el Email del paciente en la Cara 1 y guarda la ficha.');
        return;
      }
      if (!confirm(`¿Enviar copia del consentimiento LOPD al correo ${emailDestino}?`)) return;
      saveStatus.textContent = 'Enviando correo...';
      try {
        const formData = new URLSearchParams();
        formData.append('payload', JSON.stringify({
          key: accessKey,
          action: 'send_lopd_email',
          patient: {
            id: currentPatientId,
            nombre: fieldNombre.value,
            email: emailDestino,
            lopdNombre: fieldLopdNombre.value,
            lopdDni: fieldLopdDni.value,
            lopdDia: fieldLopdDia.value,
            lopdMes: fieldLopdMes.value,
            lopdAnio: fieldLopdAnio.value,
            lopdComunicaciones: (document.querySelector('input[name="lopd_comunicaciones"]:checked') || {}).value || '',
            signatureData: signaturePad.toDataURL()
          }
        }));
        const res = await fetch(GOOGLE_DRIVE_URL, { method: 'POST', body: formData });
        const result = await res.json();
        if (result.status === 'email_sent') {
          saveStatus.textContent = '✉️ Email LOPD enviado';
          alert('Copia LOPD enviada correctamente a ' + emailDestino);
        } else {
          alert('Error al enviar email: ' + (result.message || 'Verifica el correo'));
        }
      } catch (e) {
        alert('Error de red al enviar correo.');
      }
    });
  }

// ================= 5. MODO FIRMA EN MOSTRADOR (KIOSCO LOPD SIN BUCLE) =================
  const kioskBanner = document.createElement('div');
  kioskBanner.id = 'kiosk-banner';
  kioskBanner.style.cssText = 'display:none;background:#7c3aed;color:#fff;padding:12px 20px;justify-content:space-between;align-items:center;border-radius:10px;margin-bottom:14px;';
  kioskBanner.innerHTML = `
    <div><strong>✍️ MODO FIRMA DE PACIENTE</strong> — Revisa los datos LOPD, firma abajo y pulsa Confirmar.</div>
    <button type="button" id="btn-finish-kiosk" style="padding:10px 18px;background:#16a34a;color:#fff;border:none;border-radius:8px;font-weight:700;cursor:pointer;font-size:14px;">✅ Confirmar Firma y Bloquear</button>
  `;
  if (form && form.parentNode) form.parentNode.insertBefore(kioskBanner, form);

  function enterClientSignMode() {
    if (!fieldNombre.value.trim()) {
      alert('Introduce primero el nombre del paciente antes de pasarle la tablet.');
      return;
    }
    isClientSignMode = true;
    const sidebar = document.querySelector('aside') || document.querySelector('.sidebar');
    if (sidebar) sidebar.style.display = 'none';
    document.querySelectorAll('.top-actions, .tabs-nav').forEach(el => el.style.display = 'none');

    document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
    const tab2 = document.getElementById('tab-cara2');
    if (tab2) tab2.classList.add('active');
    kioskBanner.style.display = 'flex';
    requestAnimationFrame(() => signaturePad.resize());
  }

  function showKioskUnlockOverlay() {
    // Evitar crear dos pantallas de bloqueo a la vez
    if (document.getElementById('kiosk-unlock-overlay')) return;

    const overlay = document.createElement('div');
    overlay.id = 'kiosk-unlock-overlay';
    overlay.style.cssText = 'position:fixed;inset:0;background:#0f172a;color:#fff;z-index:20000;display:flex;align-items:center;justify-content:center;padding:20px;font-family:sans-serif;';
    overlay.innerHTML = `
      <div style="background:#1e293b;padding:28px;border-radius:16px;max-width:420px;width:100%;text-align:center;box-shadow:0 25px 50px -12px rgba(0,0,0,0.5);">
        <div style="font-size:42px;margin-bottom:10px;">✅</div>
        <h2 style="margin:0 0 8px;font-size:20px;color:#4ade80;">¡Firma Registrada!</h2>
        <p style="margin:0 0 20px;font-size:15px;color:#cbd5e1;line-height:1.5;">
          Muchas gracias. Por favor, <strong>devuelve la tablet al especialista</strong>.
        </p>
        <div style="border-top:1px solid #334155;padding-top:18px;text-align:left;">
          <label style="display:block;font-size:13px;font-weight:600;color:#94a3b8;margin-bottom:6px;">🔒 Clave del especialista para desbloquear:</label>
          <input type="password" id="kiosk-unlock-pin" placeholder="Introduce la clave..." style="width:100%;padding:12px;border:1px solid #475569;border-radius:8px;background:#0f172a;color:#fff;font-size:16px;margin-bottom:10px;box-sizing:border-box;">
          <div id="kiosk-unlock-error" style="color:#f87171;font-size:13px;min-height:18px;margin-bottom:8px;"></div>
          <button type="button" id="btn-kiosk-unlock-submit" style="width:100%;padding:12px;background:#0284c7;color:#fff;border:none;border-radius:8px;font-weight:700;font-size:15px;cursor:pointer;">Desbloquear Panel Clínico</button>
        </div>
      </div>
    `;
    document.body.appendChild(overlay);

    const pinInput = overlay.querySelector('#kiosk-unlock-pin');
    const errorEl = overlay.querySelector('#kiosk-unlock-error');
    const submitBtn = overlay.querySelector('#btn-kiosk-unlock-submit');

    function tryUnlock() {
      const entered = pinInput.value.trim();
      if (entered === accessKey) {
        isClientSignMode = false;
        const sidebar = document.querySelector('aside') || document.querySelector('.sidebar');
        if (sidebar) sidebar.style.display = '';
        document.querySelectorAll('.top-actions, .tabs-nav').forEach(el => el.style.display = '');
        kioskBanner.style.display = 'none';
        overlay.remove();
      } else {
        errorEl.textContent = '❌ Clave incorrecta. Inténtalo de nuevo.';
        pinInput.value = '';
        pinInput.focus();
      }
    }

    submitBtn.addEventListener('click', tryUnlock);
    pinInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        tryUnlock();
      }
    });
  }

  let isFinishingKiosk = false;
  document.getElementById('btn-finish-kiosk').addEventListener('click', async () => {
    if (isFinishingKiosk) return;
    isFinishingKiosk = true;
    const btnFinish = document.getElementById('btn-finish-kiosk');
    btnFinish.disabled = true;
    btnFinish.textContent = 'Guardando firma...';

    try {
      await saveCurrentPatient();
      // Solo mostrar pantalla de bloqueo si la ficha se guardó correctamente en Drive
      if (saveStatus.textContent.includes('Guardado')) {
        showKioskUnlockOverlay();
      }
    } finally {
      isFinishingKiosk = false;
      btnFinish.disabled = false;
      btnFinish.textContent = '✅ Confirmar Firma y Bloquear';
    }
  });
  // ================= 6. HISTORIAL DE SESIONES + PRÓXIMA REVISIÓN EN CARA 1 =================
  const tabCara1 = document.getElementById('tab-cara1');
  let nextReviewInput = null;

  if (tabCara1) {
    const sessionsBox = document.createElement('div');
    sessionsBox.style.cssText = 'margin-top:20px;padding:18px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;';
    sessionsBox.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:12px;">
        <h3 style="margin:0;font-size:16px;color:#0f172a;">📋 Historial de Sesiones y Evolución</h3>
        <div style="display:flex;align-items:center;gap:8px;">
          <label style="font-size:13px;font-weight:600;color:#334155;">📅 Próxima revisión:</label>
          <input type="date" id="next-review-date" style="padding:6px 10px;border:1px solid #cbd5e1;border-radius:6px;font-size:13px;">
        </div>
      </div>

      <div class="no-print" style="background:#fff;padding:14px;border-radius:8px;border:1px solid #cbd5e1;margin-bottom:14px;">
        <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(180px, 1fr));gap:10px;margin-bottom:10px;">
          <div>
            <label style="display:block;font-size:12px;font-weight:600;color:#475569;">Fecha Sesión</label>
            <input type="date" id="sess-date" style="width:100%;padding:7px;border:1px solid #cbd5e1;border-radius:6px;">
          </div>
          <div>
            <label style="display:block;font-size:12px;font-weight:600;color:#475569;">Dolor Inicial (EVA 1-10)</label>
            <select id="sess-pain-start" style="width:100%;padding:7px;border:1px solid #cbd5e1;border-radius:6px;">
              <option value="">Seleccionar...</option>
              <option value="1">1 - Muy leve (Verde)</option>
              <option value="2">2 - Leve</option>
              <option value="3">3 - Moderado bajo</option>
              <option value="4">4 - Moderado</option>
              <option value="5">5 - Medio (Amarillo)</option>
              <option value="6">6 - Molesto</option>
              <option value="7">7 - Intenso (Naranja)</option>
              <option value="8">8 - Muy intenso</option>
              <option value="9">9 - Severo (Rojo)</option>
              <option value="10">10 - Insoportable</option>
            </select>
          </div>
          <div>
            <label style="display:block;font-size:12px;font-weight:600;color:#475569;">Dolor Final (EVA 1-10)</label>
            <select id="sess-pain-end" style="width:100%;padding:7px;border:1px solid #cbd5e1;border-radius:6px;">
              <option value="">Seleccionar...</option>
              <option value="0">0 - Sin dolor</option>
              <option value="1">1 - Muy leve</option>
              <option value="2">2 - Leve</option>
              <option value="3">3 - Moderado bajo</option>
              <option value="4">4 - Moderado</option>
              <option value="5">5 - Medio</option>
              <option value="6">6 - Molesto</option>
              <option value="7">7 - Intenso</option>
              <option value="8">8 - Muy intenso</option>
              <option value="9">9 - Severo</option>
              <option value="10">10 - Insoportable</option>
            </select>
          </div>
        </div>
        <div style="margin-bottom:10px;">
          <label style="display:block;font-size:12px;font-weight:600;color:#475569;">Técnica aplicada y evolución de la sesión</label>
          <textarea id="sess-notes" rows="2" placeholder="Ej: Descarga lumbar + osteopatía L4-L5. Mejora movilidad..." style="width:100%;padding:8px;border:1px solid #cbd5e1;border-radius:6px;"></textarea>
        </div>
        <button type="button" id="btn-add-session" style="padding:8px 14px;background:#0f172a;color:#fff;border:none;border-radius:6px;font-weight:600;font-size:13px;cursor:pointer;">+ Añadir Sesión al Historial</button>
      </div>

      <div id="sessions-list-container" style="display:flex;flex-direction:column;gap:8px;"></div>
    `;
    tabCara1.appendChild(sessionsBox);
    nextReviewInput = document.getElementById('next-review-date');
    document.getElementById('sess-date').value = new Date().toISOString().slice(0, 10);

    document.getElementById('btn-add-session').addEventListener('click', () => {
      const notes = document.getElementById('sess-notes').value.trim();
      const sDate = document.getElementById('sess-date').value;
      const pStart = document.getElementById('sess-pain-start').value;
      const pEnd = document.getElementById('sess-pain-end').value;
      if (!notes && !pStart) {
        alert('Escribe alguna nota de la sesión o selecciona el nivel de dolor.');
        return;
      }
      currentSessions.unshift({
        id: Date.now().toString(),
        date: sDate || new Date().toISOString().slice(0, 10),
        painStart: pStart,
        painEnd: pEnd,
        notes: notes
      });
      document.getElementById('sess-notes').value = '';
      document.getElementById('sess-pain-start').value = '';
      document.getElementById('sess-pain-end').value = '';
      renderSessionsList();
    });
  }

  function renderSessionsList() {
    const container = document.getElementById('sessions-list-container');
    if (!container) return;
    if (currentSessions.length === 0) {
      container.innerHTML = '<p style="margin:0;font-size:13px;color:#64748b;">Aún no hay sesiones individuales registradas para este paciente.</p>';
      return;
    }
    container.innerHTML = currentSessions.map((s, idx) => `
      <div style="background:#fff;padding:10px 12px;border-radius:6px;border-left:4px solid #0284c7;display:flex;justify-content:space-between;align-items:flex-start;gap:10px;">
        <div>
          <div style="font-size:12px;font-weight:700;color:#0f172a;">
            📅 ${s.date} 
            ${s.painStart ? `<span style="margin-left:8px;background:#fee2e2;color:#991b1b;padding:2px 6px;border-radius:4px;">Dolor inicio: ${s.painStart}/10</span>` : ''}
            ${s.painEnd ? `<span style="margin-left:6px;background:#dcfce7;color:#166534;padding:2px 6px;border-radius:4px;">Dolor fin: ${s.painEnd}/10</span>` : ''}
          </div>
          <p style="margin:4px 0 0;font-size:13px;color:#334155;">${s.notes || ''}</p>
        </div>
        <button type="button" class="no-print" onclick="window.removeSessionItem(${idx})" style="background:none;border:none;color:#ef4444;cursor:pointer;font-size:14px;" title="Eliminar sesión">✕</button>
      </div>
    `).join('');
  }

  window.removeSessionItem = (idx) => {
    currentSessions.splice(idx, 1);
    renderSessionsList();
  };

  // ================= 7. LIENZOS DE DIBUJO CON DESHACER Y SELLOS CLÍNICOS =================
  function setupDrawingCanvas(canvasEl, getColorFn, getStampFn, lineWidth = 3) {
    if (!canvasEl) {
      return { resize() { }, clear() { }, undo() { }, toDataURL() { return null; }, loadFromDataURL() { } };
    }
    const ctx = canvasEl.getContext('2d');
    let drawing = false;
    let hasInk = false;
    let historyStack = []; // Pila para deshacer trazos

    function saveHistoryState() {
      if (canvasEl.width > 0 && canvasEl.height > 0) {
        historyStack.push(canvasEl.toDataURL('image/png'));
        if (historyStack.length > 25) historyStack.shift();
      }
    }

    function resize() {
      const rect = canvasEl.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;

      const lastImg = historyStack.length > 0 ? historyStack[historyStack.length - 1] : null;
      canvasEl.width = rect.width;
      canvasEl.height = rect.height;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = lineWidth;

      if (lastImg) {
        const img = new Image();
        img.onload = () => ctx.drawImage(img, 0, 0, canvasEl.width, canvasEl.height);
        img.src = lastImg;
      }
    }

    function getCoords(e) {
      const rect = canvasEl.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    }

    canvasEl.addEventListener('pointerdown', (e) => {
      if (canvasEl.width === 0) resize();
      saveHistoryState();
      const pos = getCoords(e);
      const stamp = getStampFn ? getStampFn() : null;

      if (stamp) {
        // Estampar icono clínico
        hasInk = true;
        ctx.font = '22px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(stamp, pos.x, pos.y);
        saveHistoryState();
        return;
      }

      canvasEl.setPointerCapture(e.pointerId);
      drawing = true;
      hasInk = true;
      ctx.strokeStyle = getColorFn();
      ctx.lineWidth = lineWidth;
      ctx.beginPath();
      ctx.moveTo(pos.x, pos.y);
      ctx.lineTo(pos.x + 0.1, pos.y + 0.1);
      ctx.stroke();
    });

    canvasEl.addEventListener('pointermove', (e) => {
      if (!drawing) return;
      const pos = getCoords(e);
      ctx.lineTo(pos.x, pos.y);
      ctx.stroke();
    });

    function endStroke(e) {
      if (!drawing) return;
      drawing = false;
      if (canvasEl.hasPointerCapture(e.pointerId)) {
        canvasEl.releasePointerCapture(e.pointerId);
      }
      saveHistoryState();
    }

    canvasEl.addEventListener('pointerup', endStroke);
    canvasEl.addEventListener('pointercancel', endStroke);

    return {
      resize,
      clear() {
        ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);
        hasInk = false;
        historyStack = [];
      },
      undo() {
        if (historyStack.length <= 1) {
          this.clear();
          return;
        }
        historyStack.pop();
        const prevData = historyStack[historyStack.length - 1];
        ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);
        const img = new Image();
        img.onload = () => ctx.drawImage(img, 0, 0, canvasEl.width, canvasEl.height);
        img.src = prevData;
      },
      toDataURL() {
        return hasInk ? canvasEl.toDataURL('image/jpeg', 0.65) : null;
      },
      loadFromDataURL(dataUrl) {
        this.clear();
        if (!dataUrl) return;
        historyStack = [dataUrl];
        hasInk = true;
        resize();
        const img = new Image();
        img.onload = () => {
          if (canvasEl.width > 0) ctx.drawImage(img, 0, 0, canvasEl.width, canvasEl.height);
        };
        img.src = dataUrl;
      }
    };
  }

  const bodyCanvasEl = document.getElementById('body-canvas');
  const markersLayerEl = document.getElementById('markers-layer');
  const bodyMapContainerEl = document.getElementById('body-map-container');

  const bodyPad = setupDrawingCanvas(bodyCanvasEl, () => activeBodyColor, () => activeStamp, 4);
  const signaturePad = setupDrawingCanvas(document.getElementById('signature-pad'), () => '#0f172a', null, 2.5);

  // Añadir botones de Sellos Clínicos y Deshacer junto a los colores del mapa corporal
  const btnClearMarkers = document.getElementById('btn-clear-markers');
  if (btnClearMarkers && btnClearMarkers.parentNode) {
    const toolsExtra = document.createElement('div');
    toolsExtra.className = 'no-print';
    toolsExtra.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px;margin-top:8px;align-items:center;';
    toolsExtra.innerHTML = `
      <span style="font-size:12px;font-weight:600;color:#475569;">Sellos:</span>
      <button type="button" class="stamp-btn" data-stamp="🔥" style="padding:4px 8px;border:1px solid #cbd5e1;border-radius:6px;background:#fff;cursor:pointer;">🔥 Inflamación</button>
      <button type="button" class="stamp-btn" data-stamp="⚡" style="padding:4px 8px;border:1px solid #cbd5e1;border-radius:6px;background:#fff;cursor:pointer;">⚡ Dolor</button>
      <button type="button" class="stamp-btn" data-stamp="🧊" style="padding:4px 8px;border:1px solid #cbd5e1;border-radius:6px;background:#fff;cursor:pointer;">🧊 Contractura</button>
      <button type="button" class="stamp-btn" data-stamp="📍" style="padding:4px 8px;border:1px solid #cbd5e1;border-radius:6px;background:#fff;cursor:pointer;">📍 Punción</button>
      <button type="button" id="btn-undo-body" style="padding:4px 10px;border:1px solid #94a3b8;border-radius:6px;background:#f1f5f9;font-weight:600;cursor:pointer;margin-left:auto;">↩️ Deshacer</button>
    `;
    btnClearMarkers.parentNode.appendChild(toolsExtra);

    toolsExtra.querySelectorAll('.stamp-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const already = btn.dataset.stamp === activeStamp;
        toolsExtra.querySelectorAll('.stamp-btn').forEach(b => b.style.background = '#fff');
        if (already) {
          activeStamp = null;
        } else {
          activeStamp = btn.dataset.stamp;
          btn.style.background = '#e0f2fe';
        }
      });
    });

    document.getElementById('btn-undo-body').addEventListener('click', () => {
      bodyPad.undo();
      if (bodyMarkers.length > 0) {
        bodyMarkers.pop();
        renderBodyMarkers();
      }
    });
  }

  document.querySelectorAll('.marker-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeStamp = null;
      document.querySelectorAll('.stamp-btn').forEach(b => b.style.background = '#fff');
      document.querySelectorAll('.marker-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      activeBodyColor = btn.dataset.color;
    });
  });

  if (!bodyCanvasEl && bodyMapContainerEl && markersLayerEl) {
    bodyMapContainerEl.addEventListener('click', (e) => {
      if (e.target.classList.contains('body-marker')) {
        bodyMarkers.splice(Number(e.target.dataset.index), 1);
        renderBodyMarkers();
        return;
      }
      const rect = bodyMapContainerEl.getBoundingClientRect();
      bodyMarkers.push({
        x: ((e.clientX - rect.left) / rect.width) * 100,
        y: ((e.clientY - rect.top) / rect.height) * 100,
        color: activeBodyColor,
        stamp: activeStamp
      });
      renderBodyMarkers();
    });
  }

  function renderBodyMarkers() {
    if (!markersLayerEl) return;
    markersLayerEl.innerHTML = '';
    bodyMarkers.forEach((m, index) => {
      const dot = document.createElement('div');
      dot.className = 'body-marker';
      dot.style.left = `${m.x}%`;
      dot.style.top = `${m.y}%`;
      if (m.stamp) {
        dot.textContent = m.stamp;
        dot.style.background = 'transparent';
        dot.style.fontSize = '18px';
      } else {
        dot.style.backgroundColor = m.color;
      }
      dot.dataset.index = index;
      markersLayerEl.appendChild(dot);
    });
  }

  if (btnClearMarkers) {
    btnClearMarkers.addEventListener('click', () => {
      bodyPad.clear();
      bodyMarkers = [];
      renderBodyMarkers();
    });
  }

  const btnClearSignature = document.getElementById('btn-clear-signature');
  if (btnClearSignature) {
    btnClearSignature.addEventListener('click', () => signaturePad.clear());
  }

  // ================= 8. ESCÁNER AVANZADO (LOTE, CONTRASTE B/N, ROTAR 90°, OCR) =================
  const scannedViewer = document.createElement('div');
  scannedViewer.id = 'scanned-viewer';
  scannedViewer.style.cssText = 'display:none;background:#fff;padding:24px;border-radius:12px;box-shadow:0 2px 10px rgba(0,0,0,0.06);margin-top:16px;';
  if (form && form.parentNode) form.parentNode.insertBefore(scannedViewer, form);

  const scanModal = document.createElement('div');
  scanModal.id = 'scan-modal';
  scanModal.style.cssText = 'display:none;position:fixed;inset:0;background:rgba(15,23,42,0.8);z-index:9999;align-items:center;justify-content:center;padding:12px;';
  scanModal.innerHTML = `
    <div style="background:#fff;border-radius:14px;max-width:580px;width:100%;max-height:94vh;overflow-y:auto;padding:20px;box-shadow:0 20px 25px -5px rgba(0,0,0,0.25);">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
        <h3 style="margin:0;font-size:18px;color:#0f172a;">📷 Escáner Rápido de Fichas Físicas</h3>
        <button type="button" id="btn-close-scan" style="background:none;border:none;font-size:24px;cursor:pointer;color:#64748b;">×</button>
      </div>

      <div style="display:flex;flex-direction:column;gap:10px;">
        <div>
          <label style="display:block;font-size:13px;font-weight:600;margin-bottom:4px;color:#334155;">Nombre y Apellidos del Paciente *</label>
          <input type="text" id="scan-nombre" placeholder="Ej: María García López" style="width:100%;padding:10px;border:1px solid #cbd5e1;border-radius:8px;font-size:15px;">
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
          <div>
            <label style="display:block;font-size:13px;font-weight:600;margin-bottom:4px;color:#334155;">Teléfono (opcional)</label>
            <input type="tel" id="scan-telefono" placeholder="600 000 000" style="width:100%;padding:9px;border:1px solid #cbd5e1;border-radius:8px;font-size:14px;">
          </div>
          <div>
            <label style="display:block;font-size:13px;font-weight:600;margin-bottom:4px;color:#334155;">DNI/NIE (opcional)</label>
            <input type="text" id="scan-dni" placeholder="12345678A" style="width:100%;padding:9px;border:1px solid #cbd5e1;border-radius:8px;font-size:14px;">
          </div>
        </div>

        <!-- CARA 1 -->
        <div style="border:2px dashed #94a3b8;border-radius:10px;padding:12px;text-align:center;background:#f8fafc;">
          <p style="margin:0 0 8px;font-weight:600;font-size:14px;color:#1e293b;">1. Cara Delantera (Datos Clínicos)</p>
          <label style="display:inline-block;padding:9px 16px;background:#0f172a;color:#fff;border-radius:8px;cursor:pointer;font-size:14px;font-weight:600;">
            📸 Hacer Foto Cara 1
            <input type="file" id="input-scan-front" accept="image/*" capture="environment" style="display:none;">
          </label>
          <div id="controls-front" style="display:none;margin-top:8px;gap:8px;justify-content:center;">
            <button type="button" id="btn-rotate-front" style="padding:5px 10px;background:#e2e8f0;border:none;border-radius:6px;font-size:12px;font-weight:600;cursor:pointer;">🔄 Rotar 90°</button>
            <button type="button" id="btn-bw-front" style="padding:5px 10px;background:#e2e8f0;border:none;border-radius:6px;font-size:12px;font-weight:600;cursor:pointer;"> contrastes B/N</button>
          </div>
          <img id="preview-scan-front" style="display:none;max-width:100%;max-height:190px;margin:10px auto 0;border-radius:6px;border:1px solid #cbd5e1;">
        </div>

        <!-- CARA 2 -->
        <div style="border:2px dashed #94a3b8;border-radius:10px;padding:12px;text-align:center;background:#f8fafc;">
          <p style="margin:0 0 8px;font-weight:600;font-size:14px;color:#1e293b;">2. Cara Trasera (LOPD y Firma)</p>
          <label style="display:inline-block;padding:9px 16px;background:#0f172a;color:#fff;border-radius:8px;cursor:pointer;font-size:14px;font-weight:600;">
            📸 Hacer Foto Cara 2
            <input type="file" id="input-scan-back" accept="image/*" capture="environment" style="display:none;">
          </label>
          <div id="controls-back" style="display:none;margin-top:8px;gap:8px;justify-content:center;">
            <button type="button" id="btn-rotate-back" style="padding:5px 10px;background:#e2e8f0;border:none;border-radius:6px;font-size:12px;font-weight:600;cursor:pointer;">🔄 Rotar 90°</button>
            <button type="button" id="btn-bw-back" style="padding:5px 10px;background:#e2e8f0;border:none;border-radius:6px;font-size:12px;font-weight:600;cursor:pointer;"> contrastes B/N</button>
          </div>
          <img id="preview-scan-back" style="display:none;max-width:100%;max-height:190px;margin:10px auto 0;border-radius:6px;border:1px solid #cbd5e1;">
        </div>

        <label style="display:flex;align-items:center;gap:8px;font-size:13px;font-weight:600;color:#0369a1;background:#e0f2fe;padding:8px 12px;border-radius:8px;cursor:pointer;">
          <input type="checkbox" id="chk-batch-mode" checked>
          Modo Ráfaga: mantener ventana abierta para escanear la siguiente ficha
        </label>

        <div id="scan-status-msg" style="font-size:13px;color:#0284c7;text-align:center;font-weight:600;"></div>

        <button type="button" id="btn-save-scan" style="width:100%;padding:12px;background:#16a34a;color:#fff;border:none;border-radius:8px;font-weight:700;font-size:15px;cursor:pointer;">
          💾 Guardar Ficha Escaneada en Drive
        </button>
      </div>
    </div>
  `;
  document.body.appendChild(scanModal);

  let scanFrontBase64 = null;
  let scanBackBase64 = null;

  function processCameraImage(file) {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          const MAX_WIDTH = 1400;
          let width = img.width;
          let height = img.height;
          if (width > MAX_WIDTH) {
            height = Math.round((height * MAX_WIDTH) / width);
            width = MAX_WIDTH;
          }
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL('image/jpeg', 0.8));
        };
        img.src = e.target.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function transformImageBase64(base64, mode) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        if (mode === 'rotate') {
          canvas.width = img.height;
          canvas.height = img.width;
          ctx.translate(canvas.width / 2, canvas.height / 2);
          ctx.rotate((90 * Math.PI) / 180);
          ctx.drawImage(img, -img.width / 2, -img.height / 2);
        } else if (mode === 'bw') {
          canvas.width = img.width;
          canvas.height = img.height;
          ctx.drawImage(img, 0, 0);
          const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const d = imgData.data;
          for (let i = 0; i < d.length; i += 4) {
            const avg = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
            // Aumentar contraste tipo escáner
            const val = avg > 140 ? 255 : Math.max(0, avg * 0.75);
            d[i] = d[i + 1] = d[i + 2] = val;
          }
          ctx.putImageData(imgData, 0, 0);
        }
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.src = base64;
    });
  }

  document.getElementById('input-scan-front').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    scanFrontBase64 = await processCameraImage(file);
    const prev = document.getElementById('preview-scan-front');
    prev.src = scanFrontBase64;
    prev.style.display = 'block';
    document.getElementById('controls-front').style.display = 'flex';
  });

  document.getElementById('input-scan-back').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    scanBackBase64 = await processCameraImage(file);
    const prev = document.getElementById('preview-scan-back');
    prev.src = scanBackBase64;
    prev.style.display = 'block';
    document.getElementById('controls-back').style.display = 'flex';
  });

  document.getElementById('btn-rotate-front').addEventListener('click', async () => {
    if (!scanFrontBase64) return;
    scanFrontBase64 = await transformImageBase64(scanFrontBase64, 'rotate');
    document.getElementById('preview-scan-front').src = scanFrontBase64;
  });

  document.getElementById('btn-bw-front').addEventListener('click', async () => {
    if (!scanFrontBase64) return;
    scanFrontBase64 = await transformImageBase64(scanFrontBase64, 'bw');
    document.getElementById('preview-scan-front').src = scanFrontBase64;
  });

  document.getElementById('btn-rotate-back').addEventListener('click', async () => {
    if (!scanBackBase64) return;
    scanBackBase64 = await transformImageBase64(scanBackBase64, 'rotate');
    document.getElementById('preview-scan-back').src = scanBackBase64;
  });

  document.getElementById('btn-bw-back').addEventListener('click', async () => {
    if (!scanBackBase64) return;
    scanBackBase64 = await transformImageBase64(scanBackBase64, 'bw');
    document.getElementById('preview-scan-back').src = scanBackBase64;
  });

  function resetScanModalFields() {
    document.getElementById('scan-nombre').value = '';
    document.getElementById('scan-telefono').value = '';
    document.getElementById('scan-dni').value = '';
    document.getElementById('input-scan-front').value = '';
    document.getElementById('input-scan-back').value = '';
    document.getElementById('preview-scan-front').style.display = 'none';
    document.getElementById('preview-scan-back').style.display = 'none';
    document.getElementById('controls-front').style.display = 'none';
    document.getElementById('controls-back').style.display = 'none';
    scanFrontBase64 = null;
    scanBackBase64 = null;
  }

  btnScanOpen.addEventListener('click', () => {
    resetScanModalFields();
    document.getElementById('scan-status-msg').textContent = '';
    scanModal.style.display = 'flex';
  });

  document.getElementById('btn-close-scan').addEventListener('click', () => {
    scanModal.style.display = 'none';
  });

  document.getElementById('btn-save-scan').addEventListener('click', async () => {
    const nombre = document.getElementById('scan-nombre').value.trim();
    if (!nombre) {
      alert('Escribe al menos el Nombre del paciente.');
      return;
    }
    if (!scanFrontBase64 && !scanBackBase64) {
      alert('Haz al menos una foto de la ficha antes de guardar.');
      return;
    }

    const btnSaveScan = document.getElementById('btn-save-scan');
    const statusMsg = document.getElementById('scan-status-msg');
    btnSaveScan.disabled = true;
    statusMsg.textContent = 'Subiendo fotos y ejecutando OCR en Drive...';

    const today = new Date().toISOString().slice(0, 10);
    const scannedPatient = {
      id: Date.now().toString(),
      isScanned: true,
      nombre: nombre,
      fecha: today,
      telefono: document.getElementById('scan-telefono').value.trim(),
      lopdDni: document.getElementById('scan-dni').value.trim(),
      scanFrontUrl: scanFrontBase64,
      scanBackUrl: scanBackBase64,
      updatedAt: new Date().toISOString()
    };

    try {
      const formData = new URLSearchParams();
      formData.append('payload', JSON.stringify({ key: accessKey, action: 'save', patient: scannedPatient }));

      const res = await fetch(GOOGLE_DRIVE_URL, { method: 'POST', body: formData });
      const result = await res.json();

      if (result.status === 'ok') {
        const savedObj = result.patient || scannedPatient;
        patients.unshift(savedObj);
        localStorage.setItem(LOCAL_BACKUP_KEY, JSON.stringify(patients));
        renderPatientList(searchInput.value);

        const isBatch = document.getElementById('chk-batch-mode').checked;
        if (isBatch) {
          resetScanModalFields();
          statusMsg.textContent = `✅ "${savedObj.nombre}" guardado. Lista para la siguiente ficha.`;
          document.getElementById('scan-nombre').focus();
        } else {
          scanModal.style.display = 'none';
          loadPatient(savedObj.id);
        }
        saveStatus.textContent = '✓ Ficha escaneada guardada';
      } else {
        alert('Error al guardar: ' + (result.message || 'Clave incorrecta'));
      }
    } catch (err) {
      console.error(err);
      alert('Error de conexión al subir las fotos.');
    } finally {
      btnSaveScan.disabled = false;
    }
  });

  // ================= 9. PESTAÑAS, SINCRONIZACIÓN Y CRUD =================
  const tabBtns = document.querySelectorAll('.tab-btn');
  const tabPanels = document.querySelectorAll('.tab-panel');

  tabBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      scannedViewer.style.display = 'none';
      form.style.display = 'block';
      tabBtns.forEach((b) => b.classList.remove('active'));
      tabPanels.forEach((p) => p.classList.remove('active'));
      btn.classList.add('active');
      const targetPanel = document.getElementById(`tab-${btn.dataset.tab}`);
      if (targetPanel) targetPanel.classList.add('active');

      requestAnimationFrame(() => {
        if (btn.dataset.tab === 'cara1') bodyPad.resize();
        if (btn.dataset.tab === 'cara2') signaturePad.resize();
      });
    });
  });

  window.addEventListener('resize', () => {
    bodyPad.resize();
    signaturePad.resize();
  });

  if (fieldNombre && fieldLopdNombre) {
    fieldNombre.addEventListener('input', () => {
      if (!fieldLopdNombre.dataset.edited) fieldLopdNombre.value = fieldNombre.value;
    });
    fieldLopdNombre.addEventListener('input', () => {
      fieldLopdNombre.dataset.edited = 'true';
    });
  }

async function loadFromDrive() {
    renderPatientList(searchInput.value);
    saveStatus.textContent = 'Sincronizando Drive...';
    try {
      const response = await fetch(`${GOOGLE_DRIVE_URL}?key=${encodeURIComponent(accessKey || '')}&t=${Date.now()}`);
      const drivePatients = await response.json();

      if (drivePatients && drivePatients.status === 'error') {
        localStorage.removeItem(SECRET_KEY_STORAGE);
        localStorage.removeItem(LOCAL_BACKUP_KEY);
        document.body.innerHTML = '<div style="padding:40px;font-family:sans-serif;text-align:center;"><h2>🔒 Clave incorrecta</h2><p>Acceso denegado. Recarga la página e inténtalo de nuevo.</p></div>';
        return;
      }

      if (Array.isArray(drivePatients)) {
        if (drivePatients.length > 0) {
          patients = drivePatients.reverse();
          localStorage.setItem(LOCAL_BACKUP_KEY, JSON.stringify(patients));
        }
        renderPatientList(searchInput.value);
        saveStatus.textContent = `☁️ Drive conectado (${patients.length})`;
      }
    } catch (err) {
      console.error(err);
      saveStatus.textContent = '⚠️ Modo local (sin red)';
    }
  }

  function setDefaultDates() {
    const today = new Date();
    const yyyy = today.getFullYear();
    const mm = String(today.getMonth() + 1).padStart(2, '0');
    const dd = String(today.getDate()).padStart(2, '0');
    fieldFecha.value = `${yyyy}-${mm}-${dd}`;

    const meses = [
      'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
      'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'
    ];
    fieldLopdLugar.value = 'Madrid';
    fieldLopdDia.value = today.getDate();
    fieldLopdMes.value = meses[today.getMonth()];
    fieldLopdAnio.value = String(yyyy).slice(-2);
  }

  function newPatientForm() {
    currentPatientId = null;
    currentSessions = [];
    renderSessionsList();
    scannedViewer.style.display = 'none';
    duplicateBanner.style.display = 'none';
    if (dniBadge) dniBadge.textContent = '';
    if (phoneBadge) phoneBadge.textContent = '';
    if (emailBadge) emailBadge.textContent = '';
    if (birthDateInput) birthDateInput.value = '';
    if (nextReviewInput) nextReviewInput.value = '';

    form.style.display = 'block';
    form.reset();
    delete fieldLopdNombre.dataset.edited;
    bodyPad.clear();
    bodyMarkers = [];
    renderBodyMarkers();
    signaturePad.clear();
    setDefaultDates();
    saveStatus.textContent = 'Ficha nueva';
    renderPatientList(searchInput.value);
    requestAnimationFrame(() => {
      bodyPad.resize();
      signaturePad.resize();
    });
  }

async function saveCurrentPatient() {
    if (scannedViewer.style.display === 'block') {
      alert('Esta es una ficha escaneada en foto (ya está guardada en Google Drive).');
      return;
    }

    // 1. Validar Nombre
    const nombreVal = fieldNombre.value.trim();
    if (!nombreVal) {
      alert('❌ Falta el Nombre y Apellidos del paciente en la Cara 1.');
      tabBtns[0].click();
      fieldNombre.focus();
      return;
    }

    // 2. Validar Fecha de Nacimiento / Edad
    if (birthDateInput && !birthDateInput.value && !fieldEdad.value.trim()) {
      alert('❌ Selecciona la Fecha de Nacimiento del paciente en la Cara 1.');
      tabBtns[0].click();
      birthDateInput.focus();
      return;
    }

    // 3. Validar Teléfono obligatorio y correcto
    const phoneCheck = formatAndValidatePhone(fieldTelefono.value);
    if (!phoneCheck.valid) {
      alert(`❌ Teléfono incorrecto o vacío: ${phoneCheck.msg || 'Introduce 9 dígitos válidos'}`);
      tabBtns[0].click();
      fieldTelefono.focus();
      return;
    }
    fieldTelefono.value = phoneCheck.formatted;

    // 4. Validar Email obligatorio y correcto
    const emailVal = fieldEmail.value.trim();
    if (!emailVal || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailVal)) {
      alert('❌ Introduce un Email válido del paciente en la Cara 1.');
      tabBtns[0].click();
      fieldEmail.focus();
      return;
    }

    // 5. Validar Motivo de consulta
    if (!fieldMotivo.value.trim()) {
      alert('❌ Indica el Motivo de la consulta en la Cara 1.');
      tabBtns[0].click();
      fieldMotivo.focus();
      return;
    }

    // 6. Validar DNI/NIE obligatorio y real (Módulo 23)
    const dniCheck = validateSpanishDNI(fieldLopdDni.value);
    if (!dniCheck.valid) {
      alert(`❌ DNI/NIE obligatorio o incorrecto: ${dniCheck.msg || 'Introduce un DNI/NIE válido'}`);
      tabBtns[1].click();
      fieldLopdDni.focus();
      return;
    }

    // 7. Validar Firma obligatoria en Cara 2
    const sigData = signaturePad.toDataURL();
    if (!sigData) {
      alert('❌ La ficha no se puede guardar sin la firma del paciente en la Cara 2 (LOPD).');
      tabBtns[1].click();
      return;
    }

    saveStatus.textContent = 'Guardando en Drive...';

    const contras = Array.from(document.querySelectorAll('input[name="contra"]:checked')).map(
      (el) => el.value
    );

    const patientData = {
      id: currentPatientId || Date.now().toString(),
      nombre: nombreVal,
      fecha: fieldFecha.value,
      birthDate: birthDateInput ? birthDateInput.value : '',
      edad: fieldEdad.value,
      email: emailVal,
      telefono: phoneCheck.formatted,
      motivo: fieldMotivo.value.trim(),
      anamnesis: fieldAnamnesis.value,
      diagnostico: fieldDiagnostico.value,
      tratamiento: fieldTratamiento.value,
      pruebas: fieldPruebas.value,
      contraindicaciones: contras,
      contraOtroTexto: fieldContraOtroTexto.value,
      observaciones: fieldObservaciones.value,
      nextReviewDate: nextReviewInput ? nextReviewInput.value : '',
      sessions: currentSessions,
      bodyDrawingData: bodyPad.toDataURL(),
      bodyMarkers: bodyMarkers,
      lopdComunicaciones: '',
      lopdNombre: fieldLopdNombre.value || nombreVal,
      lopdDni: fieldLopdDni.value.trim().toUpperCase(),
      lopdLugar: fieldLopdLugar.value,
      lopdDia: fieldLopdDia.value,
      lopdMes: fieldLopdMes.value,
      lopdAnio: fieldLopdAnio.value,
      signatureData: sigData,
      updatedAt: new Date().toISOString()
    };

    try {
      const formData = new URLSearchParams();
      formData.append('payload', JSON.stringify({ key: accessKey, action: 'save', patient: patientData }));

      const res = await fetch(GOOGLE_DRIVE_URL, { method: 'POST', body: formData });
      const result = await res.json();
      if (result.status === 'ok') {
        const existingIndex = patients.findIndex((p) => p.id === patientData.id);
        if (existingIndex >= 0) {
          patients[existingIndex] = patientData;
        } else {
          patients.unshift(patientData);
        }
        currentPatientId = patientData.id;
        localStorage.setItem(LOCAL_BACKUP_KEY, JSON.stringify(patients));
        renderPatientList(searchInput.value);
        saveStatus.textContent = '✓ Guardado en Drive';
      } else {
        saveStatus.textContent = '🔒 Clave incorrecta';
        alert('No se pudo guardar: clave de acceso incorrecta.');
      }
    } catch (err) {
      console.error('Error Drive:', err);
      saveStatus.textContent = '⚠️ Sin conexión con Drive';
    }
  }

  function loadPatient(id) {
    const p = patients.find((item) => item.id === id);
    if (!p) return;

    currentPatientId = p.id;
    duplicateBanner.style.display = 'none';

    if (p.isScanned) {
      form.style.display = 'none';
      scannedViewer.style.display = 'block';
      scannedViewer.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #e2e8f0;padding-bottom:12px;margin-bottom:16px;flex-wrap:wrap;gap:10px;">
          <div>
            <span style="background:#e0f2fe;color:#0369a1;padding:4px 10px;border-radius:99px;font-size:12px;font-weight:700;">📷 FICHA ESCANEADA EN PAPEL</span>
            <h2 style="margin:8px 0 4px;color:#0f172a;">${p.nombre}</h2>
            <p style="margin:0;color:#64748b;font-size:14px;">Tel: ${p.telefono || 'No indicado'} · DNI: ${p.lopdDni || 'No indicado'} · Archivo: ${p.fecha || ''}</p>
          </div>
          <button type="button" id="btn-convert-digital" class="no-print" style="padding:8px 14px;background:#0f172a;color:#fff;border:none;border-radius:8px;cursor:pointer;font-size:13px;font-weight:600;">✏️ Pasar a ficha digital</button>
        </div>
        ${p.ocrText ? `<details style="margin-bottom:16px;background:#f8fafc;padding:10px;border-radius:8px;border:1px solid #e2e8f0;"><summary style="cursor:pointer;font-size:13px;font-weight:600;color:#334155;">📄 Texto detectado por OCR</summary><pre style="white-space:pre-wrap;font-size:12px;color:#475569;margin-top:8px;">${p.ocrText}</pre></details>` : ''}
        <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(280px, 1fr));gap:20px;">
          ${p.scanFrontUrl ? `<div><h4 style="margin:0 0 8px;color:#334155;">Cara 1 (Datos Clínicos)</h4><a href="${p.scanFrontUrl}" target="_blank"><img src="${p.scanFrontUrl}" style="width:100%;border-radius:8px;border:1px solid #cbd5e1;"></a></div>` : ''}
          ${p.scanBackUrl ? `<div><h4 style="margin:0 0 8px;color:#334155;">Cara 2 (LOPD y Firma)</h4><a href="${p.scanBackUrl}" target="_blank"><img src="${p.scanBackUrl}" style="width:100%;border-radius:8px;border:1px solid #cbd5e1;"></a></div>` : ''}
        </div>
      `;
      document.getElementById('btn-convert-digital').addEventListener('click', () => {
        scannedViewer.style.display = 'none';
        form.style.display = 'block';
        fieldId.value = p.id;
        fieldNombre.value = p.nombre || '';
        fieldTelefono.value = p.telefono || '';
        fieldLopdDni.value = p.lopdDni || '';
        fieldLopdNombre.value = p.nombre || '';
        if (p.ocrText) fieldObservaciones.value = 'Texto OCR:\n' + p.ocrText;
      });
      saveStatus.textContent = 'Ficha escaneada';
      renderPatientList(searchInput.value);
      return;
    }

    scannedViewer.style.display = 'none';
    form.style.display = 'block';

    fieldId.value = p.id;
    fieldNombre.value = p.nombre || '';
    fieldFecha.value = p.fecha || '';
    if (birthDateInput) {
      birthDateInput.value = p.birthDate || '';
      fieldEdad.value = p.birthDate ? calculateAgeFromBirthdate(p.birthDate) : (p.edad || '');
    } else {
      fieldEdad.value = p.edad || '';
    }
    fieldEmail.value = p.email || '';
    fieldTelefono.value = p.telefono || '';
    fieldMotivo.value = p.motivo || '';
    fieldAnamnesis.value = p.anamnesis || '';
    fieldDiagnostico.value = p.diagnostico || '';
    fieldTratamiento.value = p.tratamiento || '';
    fieldPruebas.value = p.pruebas || '';
    fieldContraOtroTexto.value = p.contraOtroTexto || '';
    fieldObservaciones.value = p.observaciones || '';
    if (nextReviewInput) nextReviewInput.value = p.nextReviewDate || '';

    currentSessions = Array.isArray(p.sessions) ? [...p.sessions] : [];
    renderSessionsList();

    document.querySelectorAll('input[name="contra"]').forEach((chk) => {
      chk.checked = (p.contraindicaciones || []).includes(chk.value);
    });

    bodyPad.loadFromDataURL(p.bodyDrawingData || null);
    bodyMarkers = p.bodyMarkers ? [...p.bodyMarkers] : [];
    renderBodyMarkers();

    document.querySelectorAll('input[name="lopd_comunicaciones"]').forEach((rad) => {
      rad.checked = rad.value === p.lopdComunicaciones;
    });
    fieldLopdNombre.value = p.lopdNombre || p.nombre || '';
    fieldLopdNombre.dataset.edited = 'true';
    fieldLopdDni.value = p.lopdDni || '';
    fieldLopdLugar.value = p.lopdLugar || 'Madrid';
    fieldLopdDia.value = p.lopdDia || '';
    fieldLopdMes.value = p.lopdMes || '';
    fieldLopdAnio.value = p.lopdAnio || '';

    // Actualizar badges de validación al cargar
    if (dniBadge) {
      const rDni = validateSpanishDNI(fieldLopdDni.value);
      dniBadge.textContent = rDni.msg;
      dniBadge.style.color = rDni.valid ? '#16a34a' : '#dc2626';
    }
    if (phoneBadge) {
      const rTel = formatAndValidatePhone(fieldTelefono.value);
      phoneBadge.textContent = rTel.msg;
      phoneBadge.style.color = rTel.valid ? '#16a34a' : '#dc2626';
    }

    signaturePad.loadFromDataURL(p.signatureData || null);

    saveStatus.textContent = 'Ficha cargada';
    renderPatientList(searchInput.value);
  }

  async function deleteCurrentPatient() {
    if (!currentPatientId) {
      newPatientForm();
      return;
    }

    const patientToDelete = patients.find((p) => p.id === currentPatientId);
    const patientName = patientToDelete ? patientToDelete.nombre : 'este paciente';
    const idToDelete = currentPatientId;

    // Crear ventana modal de confirmación estricta
    const modal = document.createElement('div');
    modal.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,0.8);z-index:10000;display:flex;align-items:center;justify-content:center;padding:16px;';
    modal.innerHTML = `
      <div style="background:#fff;border-radius:14px;max-width:440px;width:100%;padding:24px;box-shadow:0 20px 25px -5px rgba(0,0,0,0.3);font-family:inherit;">
        <h3 style="margin:0 0 10px;color:#dc2626;font-size:18px;">⚠️ Eliminar Ficha de Paciente</h3>
        <p style="margin:0 0 14px;font-size:14px;color:#334155;line-height:1.5;">
          Vas a borrar de forma permanente la ficha de <strong>${patientName}</strong> de la base de datos y de Google Drive.
        </p>
        <p style="margin:0 0 8px;font-size:13px;color:#475569;">
          Para confirmar, escribe exactamente la palabra <strong style="color:#0f172a;background:#f1f5f9;padding:2px 6px;border-radius:4px;">ELIMINAR</strong> en el cuadro:
        </p>
        <input type="text" id="confirm-delete-input" placeholder="Escribe ELIMINAR aquí..." autocomplete="off" style="width:100%;padding:10px 12px;border:2px solid #cbd5e1;border-radius:8px;font-size:15px;margin-bottom:16px;text-transform:uppercase;">
        <div style="display:flex;justify-content:flex-end;gap:10px;">
          <button type="button" id="btn-cancel-del-modal" style="padding:10px 16px;background:#e2e8f0;color:#334155;border:none;border-radius:8px;font-weight:600;cursor:pointer;">Cancelar</button>
          <button type="button" id="btn-exec-del-modal" disabled style="padding:10px 16px;background:#dc2626;color:#fff;border:none;border-radius:8px;font-weight:700;cursor:not-allowed;opacity:0.45;">Eliminar Definitivamente</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    const inputConfirm = modal.querySelector('#confirm-delete-input');
    const btnCancel = modal.querySelector('#btn-cancel-del-modal');
    const btnExec = modal.querySelector('#btn-exec-del-modal');

    inputConfirm.focus();

    // Activar el botón rojo únicamente si escribe "ELIMINAR"
    inputConfirm.addEventListener('input', () => {
      const isMatch = inputConfirm.value.trim().toUpperCase() === 'ELIMINAR';
      btnExec.disabled = !isMatch;
      btnExec.style.opacity = isMatch ? '1' : '0.45';
      btnExec.style.cursor = isMatch ? 'pointer' : 'not-allowed';
      inputConfirm.style.borderColor = isMatch ? '#dc2626' : '#cbd5e1';
    });

    btnCancel.addEventListener('click', () => {
      modal.remove();
    });

    btnExec.addEventListener('click', async () => {
      if (inputConfirm.value.trim().toUpperCase() !== 'ELIMINAR') return;

      btnExec.disabled = true;
      btnExec.textContent = 'Eliminando...';
      saveStatus.textContent = 'Eliminando de Drive...';

      try {
        const formData = new URLSearchParams();
        formData.append('payload', JSON.stringify({ key: accessKey, action: 'delete', id: idToDelete }));
        const res = await fetch(GOOGLE_DRIVE_URL, { method: 'POST', body: formData });
        const result = await res.json();

        if (result.status === 'deleted') {
          patients = patients.filter((p) => p.id !== idToDelete);
          localStorage.setItem(LOCAL_BACKUP_KEY, JSON.stringify(patients));
          modal.remove();
          newPatientForm();
          saveStatus.textContent = '✓ Eliminado de Drive';
        } else {
          modal.remove();
          saveStatus.textContent = '🔒 Clave incorrecta';
          alert('No tienes permiso para eliminar fichas.');
        }
      } catch (err) {
        console.error(err);
        modal.remove();
        saveStatus.textContent = '⚠️ Sin conexión con Drive';
        alert('Error de conexión con Google Drive.');
      }
    });
  }

  function renderPatientList(filterText = '') {
    const query = filterText.toLowerCase().trim();
    const filtered = patients.filter((p) => {
      return (
        p.nombre.toLowerCase().includes(query) ||
        (p.telefono && p.telefono.toLowerCase().includes(query)) ||
        (p.lopdDni && p.lopdDni.toLowerCase().includes(query)) ||
        (p.ocrText && p.ocrText.toLowerCase().includes(query))
      );
    });

    patientCountEl.textContent = filtered.length;
    patientListEl.innerHTML = '';

    if (filtered.length === 0) {
      const empty = document.createElement('li');
      empty.className = 'patient-item';
      empty.style.color = '#94a3b8';
      empty.textContent = 'No hay pacientes que coincidan.';
      patientListEl.appendChild(empty);
      return;
    }

    const todayStr = new Date().toISOString().slice(0, 10);

    filtered.forEach((p) => {
      const li = document.createElement('li');
      li.className = `patient-item ${p.id === currentPatientId ? 'active' : ''}`;
      const badge = p.isScanned ? '📷 Papel' : (p.signatureData ? '✍️ Firmado' : 'Sin firma');
      const reviewTag = (p.nextReviewDate && p.nextReviewDate <= todayStr)
        ? '<span style="background:#fef3c7;color:#b45309;font-size:11px;padding:1px 6px;border-radius:4px;font-weight:700;margin-left:4px;">📅 Revisión</span>'
        : '';

      li.innerHTML = `
        <div class="patient-item-name">${p.nombre} ${reviewTag}</div>
        <div class="patient-item-meta">
          <span>${p.telefono || 'Sin teléfono'}</span>
          <span>${badge}</span>
        </div>
      `;
      li.addEventListener('click', () => loadPatient(p.id));
      patientListEl.appendChild(li);
    });
  }

  document.getElementById('btn-export').addEventListener('click', () => {
    const dataStr = JSON.stringify(patients, null, 2);
    const blob = new Blob([dataStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pacientes_2mas2manos_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  });

  document.getElementById('import-file').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        const imported = JSON.parse(event.target.result);
        if (Array.isArray(imported)) {
          patients = imported;
          localStorage.setItem(LOCAL_BACKUP_KEY, JSON.stringify(patients));
          newPatientForm();
          for (const p of patients) {
            const formData = new URLSearchParams();
            formData.append('payload', JSON.stringify({ key: accessKey, action: 'save', patient: p }));
            await fetch(GOOGLE_DRIVE_URL, { method: 'POST', body: formData });
          }
          alert(`Se han subido ${patients.length} fichas a Google Drive.`);
        }
      } catch (err) {
        alert('Error al leer el archivo JSON.');
      }
    };
    reader.readAsText(file);
  });

  document.getElementById('btn-new-patient').addEventListener('click', newPatientForm);
  document.getElementById('btn-save').addEventListener('click', saveCurrentPatient);
  document.getElementById('btn-delete').addEventListener('click', deleteCurrentPatient);
  document.getElementById('btn-print').addEventListener('click', () => window.print());
  searchInput.addEventListener('input', (e) => renderPatientList(e.target.value));

  newPatientForm();
  await loadFromDrive();
});