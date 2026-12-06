const GOOGLE_DRIVE_URL = 'https://script.google.com/macros/s/AKfycbx-eYAcCOnkS6Tz5I14zAPcZo0MxpAfbANKbY6H87GGN5ezSAfqRLi4uD0VvxTryeEE/exec';

document.addEventListener('DOMContentLoaded', async () => {
  const LOCAL_BACKUP_KEY = '2mas2manos_cache_local';
  const SECRET_KEY_STORAGE = '2mas2manos_pin_acceso';

  // 1. Verificar clave de acceso antes de mostrar nada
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
  let bodyMarkers = [];

  // Referencias DOM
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
  const fieldDireccion = document.getElementById('direccion');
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

  // ================= INYECTAR INTERFAZ DE ESCÁNER Y BLOQUEO =================
  const btnNewPatient = document.getElementById('btn-new-patient');
  const btnScanOpen = document.createElement('button');
  btnScanOpen.type = 'button';
  btnScanOpen.id = 'btn-open-scanner';
  btnScanOpen.innerHTML = '📷 Escanear Ficha en Papel';
  btnScanOpen.style.cssText = 'width:100%;padding:10px 12px;margin-top:8px;background:#0284c7;color:#fff;border:none;border-radius:8px;font-weight:600;font-size:14px;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:6px;';
  if (btnNewPatient && btnNewPatient.parentNode) {
    btnNewPatient.parentNode.insertBefore(btnScanOpen, btnNewPatient.nextSibling);
  }

  // Botón para bloquear sesión cuando se deje la tablet
  const btnDelete = document.getElementById('btn-delete');
  if (btnDelete && btnDelete.parentNode) {
    const btnLock = document.createElement('button');
    btnLock.type = 'button';
    btnLock.innerHTML = '🔒 Bloquear';
    btnLock.title = 'Cerrar sesión y pedir clave de nuevo';
    btnLock.style.cssText = 'padding:8px 12px;background:#475569;color:#fff;border:none;border-radius:6px;font-weight:600;cursor:pointer;margin-left:6px;';
    btnLock.addEventListener('click', () => {
      localStorage.removeItem(SECRET_KEY_STORAGE);
      localStorage.removeItem(LOCAL_BACKUP_KEY);
      location.reload();
    });
    btnDelete.parentNode.appendChild(btnLock);
  }

  // Contenedor para mostrar ficha escaneada cuando se selecciona una de la lista
  const scannedViewer = document.createElement('div');
  scannedViewer.id = 'scanned-viewer';
  scannedViewer.style.cssText = 'display:none;background:#fff;padding:24px;border-radius:12px;box-shadow:0 2px 10px rgba(0,0,0,0.06);margin-top:16px;';
  if (form && form.parentNode) {
    form.parentNode.insertBefore(scannedViewer, form);
  }

  // Modal de Escaneo con Cámara
  const scanModal = document.createElement('div');
  scanModal.id = 'scan-modal';
  scanModal.style.cssText = 'display:none;position:fixed;inset:0;background:rgba(15,23,42,0.75);z-index:9999;align-items:center;justify-content:center;padding:16px;';
  scanModal.innerHTML = `
    <div style="background:#fff;border-radius:14px;max-width:540px;width:100%;max-height:92vh;overflow-y:auto;padding:22px;box-shadow:0 20px 25px -5px rgba(0,0,0,0.2);">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
        <h3 style="margin:0;font-size:18px;color:#0f172a;">📷 Escanear Ficha Física</h3>
        <button type="button" id="btn-close-scan" style="background:none;border:none;font-size:22px;cursor:pointer;color:#64748b;">×</button>
      </div>
      <div style="display:flex;flex-direction:column;gap:12px;">
        <div>
          <label style="display:block;font-size:13px;font-weight:600;margin-bottom:4px;color:#334155;">Nombre y Apellidos del Paciente *</label>
          <input type="text" id="scan-nombre" placeholder="Ej: María García López" style="width:100%;padding:10px;border:1px solid #cbd5e1;border-radius:8px;font-size:15px;">
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
          <div>
            <label style="display:block;font-size:13px;font-weight:600;margin-bottom:4px;color:#334155;">Teléfono (opcional)</label>
            <input type="tel" id="scan-telefono" placeholder="600 000 000" style="width:100%;padding:10px;border:1px solid #cbd5e1;border-radius:8px;font-size:14px;">
          </div>
          <div>
            <label style="display:block;font-size:13px;font-weight:600;margin-bottom:4px;color:#334155;">DNI (opcional)</label>
            <input type="text" id="scan-dni" placeholder="12345678A" style="width:100%;padding:10px;border:1px solid #cbd5e1;border-radius:8px;font-size:14px;">
          </div>
        </div>

        <div style="border:2px dashed #94a3b8;border-radius:10px;padding:12px;text-align:center;background:#f8fafc;">
          <p style="margin:0 0 8px;font-weight:600;font-size:14px;color:#1e293b;">1. Cara Delantera (Datos y Cuerpo)</p>
          <label style="display:inline-block;padding:10px 16px;background:#0f172a;color:#fff;border-radius:8px;cursor:pointer;font-size:14px;font-weight:600;">
            📸 Hacer Foto Cara 1
            <input type="file" id="input-scan-front" accept="image/*" capture="environment" style="display:none;">
          </label>
          <img id="preview-scan-front" style="display:none;max-width:100%;max-height:180px;margin:10px auto 0;border-radius:6px;border:1px solid #cbd5e1;">
        </div>

        <div style="border:2px dashed #94a3b8;border-radius:10px;padding:12px;text-align:center;background:#f8fafc;">
          <p style="margin:0 0 8px;font-weight:600;font-size:14px;color:#1e293b;">2. Cara Trasera (LOPD y Firma)</p>
          <label style="display:inline-block;padding:10px 16px;background:#0f172a;color:#fff;border-radius:8px;cursor:pointer;font-size:14px;font-weight:600;">
            📸 Hacer Foto Cara 2
            <input type="file" id="input-scan-back" accept="image/*" capture="environment" style="display:none;">
          </label>
          <img id="preview-scan-back" style="display:none;max-width:100%;max-height:180px;margin:10px auto 0;border-radius:6px;border:1px solid #cbd5e1;">
        </div>

        <div id="scan-status-msg" style="font-size:13px;color:#0284c7;text-align:center;font-weight:600;"></div>

        <button type="button" id="btn-save-scan" style="width:100%;padding:12px;background:#16a34a;color:#fff;border:none;border-radius:8px;font-weight:700;font-size:15px;cursor:pointer;margin-top:4px;">
          💾 Guardar Ficha Escaneada en Drive
        </button>
      </div>
    </div>
  `;
  document.body.appendChild(scanModal);

  let scanFrontBase64 = null;
  let scanBackBase64 = null;

  // Comprimir foto de cámara para que sea nítida y suba en 1 segundo
  function compressCameraImage(file) {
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
          resolve(canvas.toDataURL('image/jpeg', 0.78));
        };
        img.src = e.target.result;
      };
      reader.readAsDataURL(file);
    });
  }

  document.getElementById('input-scan-front').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    document.getElementById('scan-status-msg').textContent = 'Procesando foto Cara 1...';
    scanFrontBase64 = await compressCameraImage(file);
    const prev = document.getElementById('preview-scan-front');
    prev.src = scanFrontBase64;
    prev.style.display = 'block';
    document.getElementById('scan-status-msg').textContent = '';
  });

  document.getElementById('input-scan-back').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    document.getElementById('scan-status-msg').textContent = 'Procesando foto Cara 2...';
    scanBackBase64 = await compressCameraImage(file);
    const prev = document.getElementById('preview-scan-back');
    prev.src = scanBackBase64;
    prev.style.display = 'block';
    document.getElementById('scan-status-msg').textContent = '';
  });

  btnScanOpen.addEventListener('click', () => {
    document.getElementById('scan-nombre').value = '';
    document.getElementById('scan-telefono').value = '';
    document.getElementById('scan-dni').value = '';
    document.getElementById('input-scan-front').value = '';
    document.getElementById('input-scan-back').value = '';
    document.getElementById('preview-scan-front').style.display = 'none';
    document.getElementById('preview-scan-back').style.display = 'none';
    document.getElementById('scan-status-msg').textContent = '';
    scanFrontBase64 = null;
    scanBackBase64 = null;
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
    statusMsg.textContent = 'Subiendo fotos a Google Drive... (tarda 2-3 segundos)';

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

      const res = await fetch(GOOGLE_DRIVE_URL, {
        method: 'POST',
        body: formData
      });
      const result = await res.json();

      if (result.status === 'ok') {
        const savedObj = result.patient || scannedPatient;
        patients.unshift(savedObj);
        localStorage.setItem(LOCAL_BACKUP_KEY, JSON.stringify(patients));
        renderPatientList(searchInput.value);
        scanModal.style.display = 'none';
        loadPatient(savedObj.id);
        saveStatus.textContent = '✓ Ficha escaneada guardada';
      } else {
        alert('Error al guardar: ' + (result.message || 'Clave incorrecta'));
      }
    } catch (err) {
      console.error(err);
      alert('Error de conexión al subir las fotos.');
    } finally {
      btnSaveScan.disabled = false;
      statusMsg.textContent = '';
    }
  });

  // ================= UTILIDAD LIENZOS (FIRMA Y CUERPO) =================
  function setupDrawingCanvas(canvasEl, getColorFn, lineWidth = 3) {
    if (!canvasEl) {
      return { resize() {}, clear() {}, toDataURL() { return null; }, loadFromDataURL() {} };
    }
    const ctx = canvasEl.getContext('2d');
    let drawing = false;
    let hasInk = false;
    let savedImage = null;

    function resize() {
      const rect = canvasEl.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;

      if (hasInk) savedImage = canvasEl.toDataURL('image/png');

      canvasEl.width = rect.width;
      canvasEl.height = rect.height;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = lineWidth;

      if (savedImage) {
        const img = new Image();
        img.onload = () => ctx.drawImage(img, 0, 0, canvasEl.width, canvasEl.height);
        img.src = savedImage;
      }
    }

    function getCoords(e) {
      const rect = canvasEl.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    }

    canvasEl.addEventListener('pointerdown', (e) => {
      if (canvasEl.width === 0) resize();
      canvasEl.setPointerCapture(e.pointerId);
      drawing = true;
      hasInk = true;
      const pos = getCoords(e);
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
      savedImage = canvasEl.toDataURL('image/png');
    }

    canvasEl.addEventListener('pointerup', endStroke);
    canvasEl.addEventListener('pointercancel', endStroke);

    return {
      resize,
      clear() {
        ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);
        hasInk = false;
        savedImage = null;
      },
      toDataURL() {
        return hasInk ? canvasEl.toDataURL('image/jpeg', 0.6) : null;
      },
      loadFromDataURL(dataUrl) {
        this.clear();
        if (!dataUrl) return;
        savedImage = dataUrl;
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

  const bodyPad = setupDrawingCanvas(bodyCanvasEl, () => activeBodyColor, 4);
  const signaturePad = setupDrawingCanvas(document.getElementById('signature-pad'), () => '#0f172a', 2.5);

  document.querySelectorAll('.marker-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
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
        color: activeBodyColor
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
      dot.style.backgroundColor = m.color;
      dot.dataset.index = index;
      markersLayerEl.appendChild(dot);
    });
  }

  const btnClearMarkers = document.getElementById('btn-clear-markers');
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

  // ================= PESTAÑAS =================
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

  // ================= SINCRONIZACIÓN CON GOOGLE DRIVE =================
  async function loadFromDrive() {
    renderPatientList(searchInput.value);
    saveStatus.textContent = 'Sincronizando Drive...';
    try {
      const response = await fetch(`${GOOGLE_DRIVE_URL}?key=${encodeURIComponent(accessKey || '')}`);
      const drivePatients = await response.json();

      if (drivePatients && drivePatients.status === 'error') {
        localStorage.removeItem(SECRET_KEY_STORAGE);
        localStorage.removeItem(LOCAL_BACKUP_KEY);
        document.body.innerHTML = '<div style="padding:40px;font-family:sans-serif;text-align:center;"><h2>🔒 Clave incorrecta</h2><p>Acceso denegado. Recarga la página e inténtalo de nuevo.</p></div>';
        return;
      }

      if (Array.isArray(drivePatients)) {
        patients = drivePatients.reverse();
        localStorage.setItem(LOCAL_BACKUP_KEY, JSON.stringify(patients));
        renderPatientList(searchInput.value);
        saveStatus.textContent = '☁️ Drive conectado';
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
    scannedViewer.style.display = 'none';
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

    const nombreVal = fieldNombre.value.trim();
    if (!nombreVal) {
      alert('Por favor, introduce al menos el Nombre del paciente en la Cara 1.');
      tabBtns[0].click();
      fieldNombre.focus();
      return;
    }

    saveStatus.textContent = 'Guardando en Drive...';

    const contras = Array.from(document.querySelectorAll('input[name="contra"]:checked')).map(
      (el) => el.value
    );
    const lopdRadio = document.querySelector('input[name="lopd_comunicaciones"]:checked');

    const patientData = {
      id: currentPatientId || Date.now().toString(),
      nombre: nombreVal,
      fecha: fieldFecha.value,
      edad: fieldEdad.value,
      email: fieldEmail.value,
      direccion: fieldDireccion.value,
      telefono: fieldTelefono.value,
      motivo: fieldMotivo.value,
      anamnesis: fieldAnamnesis.value,
      diagnostico: fieldDiagnostico.value,
      tratamiento: fieldTratamiento.value,
      pruebas: fieldPruebas.value,
      contraindicaciones: contras,
      contraOtroTexto: fieldContraOtroTexto.value,
      observaciones: fieldObservaciones.value,
      bodyDrawingData: bodyPad.toDataURL(),
      bodyMarkers: bodyMarkers,
      lopdComunicaciones: lopdRadio ? lopdRadio.value : '',
      lopdNombre: fieldLopdNombre.value || nombreVal,
      lopdDni: fieldLopdDni.value,
      lopdLugar: fieldLopdLugar.value,
      lopdDia: fieldLopdDia.value,
      lopdMes: fieldLopdMes.value,
      lopdAnio: fieldLopdAnio.value,
      signatureData: signaturePad.toDataURL(),
      updatedAt: new Date().toISOString()
    };

    try {
      const formData = new URLSearchParams();
      formData.append('payload', JSON.stringify({ key: accessKey, action: 'save', patient: patientData }));

      const res = await fetch(GOOGLE_DRIVE_URL, {
        method: 'POST',
        body: formData
      });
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

    // Si es una ficha escaneada en papel, mostrar las fotos en grande
    if (p.isScanned) {
      form.style.display = 'none';
      scannedViewer.style.display = 'block';
      scannedViewer.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #e2e8f0;padding-bottom:12px;margin-bottom:16px;">
          <div>
            <span style="background:#e0f2fe;color:#0369a1;padding:4px 10px;border-radius:99px;font-size:12px;font-weight:700;">📷 FICHA ESCANEADA EN PAPEL</span>
            <h2 style="margin:8px 0 4px;color:#0f172a;">${p.nombre}</h2>
            <p style="margin:0;color:#64748b;font-size:14px;">Tel: ${p.telefono || 'No indicado'} · DNI: ${p.lopdDni || 'No indicado'} · Fecha archivo: ${p.fecha || ''}</p>
          </div>
          <button type="button" id="btn-convert-digital" style="padding:8px 14px;background:#0f172a;color:#fff;border:none;border-radius:8px;cursor:pointer;font-size:13px;font-weight:600;">✏️ Editar datos digitales</button>
        </div>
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
      });
      saveStatus.textContent = 'Ficha escaneada';
      renderPatientList(searchInput.value);
      return;
    }

    // Si es ficha digital normal
    scannedViewer.style.display = 'none';
    form.style.display = 'block';

    fieldId.value = p.id;
    fieldNombre.value = p.nombre || '';
    fieldFecha.value = p.fecha || '';
    fieldEdad.value = p.edad || '';
    fieldEmail.value = p.email || '';
    fieldDireccion.value = p.direccion || '';
    fieldTelefono.value = p.telefono || '';
    fieldMotivo.value = p.motivo || '';
    fieldAnamnesis.value = p.anamnesis || '';
    fieldDiagnostico.value = p.diagnostico || '';
    fieldTratamiento.value = p.tratamiento || '';
    fieldPruebas.value = p.pruebas || '';
    fieldContraOtroTexto.value = p.contraOtroTexto || '';
    fieldObservaciones.value = p.observaciones || '';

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

    signaturePad.loadFromDataURL(p.signatureData || null);

    saveStatus.textContent = 'Ficha cargada';
    renderPatientList(searchInput.value);
  }

  async function deleteCurrentPatient() {
    if (!currentPatientId) {
      newPatientForm();
      return;
    }
    if (!confirm('¿Seguro que deseas eliminar esta ficha de paciente?')) return;

    saveStatus.textContent = 'Eliminando de Drive...';
    const idToDelete = currentPatientId;

    try {
      const formData = new URLSearchParams();
      formData.append('payload', JSON.stringify({ key: accessKey, action: 'delete', id: idToDelete }));
      const res = await fetch(GOOGLE_DRIVE_URL, {
        method: 'POST',
        body: formData
      });
      const result = await res.json();

      if (result.status === 'deleted') {
        patients = patients.filter((p) => p.id !== idToDelete);
        localStorage.setItem(LOCAL_BACKUP_KEY, JSON.stringify(patients));
        newPatientForm();
        saveStatus.textContent = '✓ Eliminado de Drive';
      } else {
        saveStatus.textContent = '🔒 Clave incorrecta';
        alert('No tienes permiso para eliminar fichas.');
      }
    } catch (err) {
      console.error(err);
      saveStatus.textContent = '⚠️ Sin conexión con Drive';
    }
  }

  function renderPatientList(filterText = '') {
    const query = filterText.toLowerCase().trim();
    const filtered = patients.filter((p) => {
      return (
        p.nombre.toLowerCase().includes(query) ||
        (p.telefono && p.telefono.toLowerCase().includes(query)) ||
        (p.lopdDni && p.lopdDni.toLowerCase().includes(query))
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

    filtered.forEach((p) => {
      const li = document.createElement('li');
      li.className = `patient-item ${p.id === currentPatientId ? 'active' : ''}`;
      const badge = p.isScanned ? '📷 Papel escaneado' : (p.signatureData ? '✍️ Firmado' : 'Sin firma');
      li.innerHTML = `
        <div class="patient-item-name">${p.nombre}</div>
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
            await fetch(GOOGLE_DRIVE_URL, {
              method: 'POST',
              body: formData
            });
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