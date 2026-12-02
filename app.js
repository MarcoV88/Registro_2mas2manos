const GOOGLE_DRIVE_URL = 'https://script.google.com/macros/s/AKfycbx-eYAcCOnkS6Tz5I14zAPcZo0MxpAfbANKbY6H87GGN5ezSAfqRLi4uD0VvxTryeEE/exec';

document.addEventListener('DOMContentLoaded', async () => {
  const LOCAL_BACKUP_KEY = '2mas2manos_cache_local';
  const SECRET_KEY_STORAGE = '2mas2manos_pin_acceso';

  // Pedir contraseña la primera vez (no queda escrita en GitHub)
  let accessKey = localStorage.getItem(SECRET_KEY_STORAGE);
  if (!accessKey) {
    accessKey = prompt('🔒 Introduce la clave de acceso de la clínica 2 MAS 2 MANOS:');
    if (accessKey) {
      localStorage.setItem(SECRET_KEY_STORAGE, accessKey.trim());
    }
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
        saveStatus.textContent = '🔒 Clave incorrecta (recarga)';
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

    const existingIndex = patients.findIndex((p) => p.id === patientData.id);
    if (existingIndex >= 0) {
      patients[existingIndex] = patientData;
    } else {
      patients.unshift(patientData);
    }
    currentPatientId = patientData.id;
    localStorage.setItem(LOCAL_BACKUP_KEY, JSON.stringify(patients));
    renderPatientList(searchInput.value);

    try {
      const formData = new URLSearchParams();
      formData.append('payload', JSON.stringify({ key: accessKey, action: 'save', patient: patientData }));

      const res = await fetch(GOOGLE_DRIVE_URL, {
        method: 'POST',
        body: formData
      });
      const result = await res.json();
      if (result.status === 'ok') {
        saveStatus.textContent = '✓ Guardado en Drive';
      } else {
        saveStatus.textContent = '🔒 Error de clave o Drive';
      }
    } catch (err) {
      console.error('Error Drive:', err);
      saveStatus.textContent = '⚠️ Guardado solo en tablet';
    }
  }

  function loadPatient(id) {
    const p = patients.find((item) => item.id === id);
    if (!p) return;

    currentPatientId = p.id;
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

    const idToDelete = currentPatientId;
    patients = patients.filter((p) => p.id !== idToDelete);
    localStorage.setItem(LOCAL_BACKUP_KEY, JSON.stringify(patients));
    newPatientForm();

    try {
      const formData = new URLSearchParams();
      formData.append('payload', JSON.stringify({ key: accessKey, action: 'delete', id: idToDelete }));
      await fetch(GOOGLE_DRIVE_URL, {
        method: 'POST',
        body: formData
      });
      saveStatus.textContent = '✓ Eliminado de Drive';
    } catch (err) {
      console.error(err);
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
      li.innerHTML = `
        <div class="patient-item-name">${p.nombre}</div>
        <div class="patient-item-meta">
          <span>${p.telefono || 'Sin teléfono'}</span>
          <span>${p.signatureData ? '✍️ Firmado' : 'Sin firma'}</span>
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