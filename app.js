document.addEventListener('DOMContentLoaded', () => {
  const STORAGE_KEY = '2mas2manos_pacientes_v1';
  let patients = JSON.parse(localStorage.getItem(STORAGE_KEY)) || [];
  let currentPatientId = null;
  let bodyMarkers = [];
  let activeMarkerColor = '#dc2626';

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

  // ================= PESTAÑAS (CARA 1 / CARA 2) =================
  const tabBtns = document.querySelectorAll('.tab-btn');
  const tabPanels = document.querySelectorAll('.tab-panel');

  tabBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      tabBtns.forEach((b) => b.classList.remove('active'));
      tabPanels.forEach((p) => p.classList.remove('active'));

      btn.classList.add('active');
      const target = document.getElementById(`tab-${btn.dataset.tab}`);
      target.classList.add('active');

      // Ajustar tamaño del canvas al mostrar Cara 2
      if (btn.dataset.tab === 'cara2') {
        resizeSignatureCanvas(true);
      }
    });
  });

  // Sincronizar nombre entre Cara 1 y Cara 2 automáticamente
  fieldNombre.addEventListener('input', () => {
    if (!fieldLopdNombre.dataset.edited) {
      fieldLopdNombre.value = fieldNombre.value;
    }
  });
  fieldLopdNombre.addEventListener('input', () => {
    fieldLopdNombre.dataset.edited = 'true';
  });

  // ================= PANEL DE FIRMA TÁCTIL (CANVAS) =================
  const canvas = document.getElementById('signature-pad');
  const ctx = canvas.getContext('2d');
  let isDrawing = false;
  let hasSignature = false;

  function resizeSignatureCanvas(preserve = false) {
    const tempImg = preserve && hasSignature ? canvas.toDataURL() : null;
    const rect = canvas.parentElement.getBoundingClientRect();
    if (rect.width === 0) return;

    canvas.width = rect.width;
    canvas.height = rect.height;
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#0f172a';

    if (tempImg) {
      const img = new Image();
      img.onload = () => ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      img.src = tempImg;
    }
  }

  function getPointerPos(e) {
    const rect = canvas.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    return {
      x: clientX - rect.left,
      y: clientY - rect.top
    };
  }

  function startDrawing(e) {
    e.preventDefault();
    isDrawing = true;
    hasSignature = true;
    const pos = getPointerPos(e);
    ctx.beginPath();
    ctx.moveTo(pos.x, pos.y);
  }

  function draw(e) {
    if (!isDrawing) return;
    e.preventDefault();
    const pos = getPointerPos(e);
    ctx.lineTo(pos.x, pos.y);
    ctx.stroke();
  }

  function stopDrawing() {
    isDrawing = false;
  }

  canvas.addEventListener('mousedown', startDrawing);
  canvas.addEventListener('mousemove', draw);
  window.addEventListener('mouseup', stopDrawing);

  canvas.addEventListener('touchstart', startDrawing, { passive: false });
  canvas.addEventListener('touchmove', draw, { passive: false });
  canvas.addEventListener('touchend', stopDrawing);

  document.getElementById('btn-clear-signature').addEventListener('click', () => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    hasSignature = false;
  });

  window.addEventListener('resize', () => resizeSignatureCanvas(true));

  // ================= MAPA CORPORAL INTERACTIVO =================
  const bodyMapContainer = document.getElementById('body-map-container');
  const markersLayer = document.getElementById('markers-layer');

  document.querySelectorAll('.marker-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.marker-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      activeMarkerColor = btn.dataset.color;
    });
  });

  bodyMapContainer.addEventListener('click', (e) => {
    if (e.target.classList.contains('body-marker')) {
      const idx = Number(e.target.dataset.index);
      bodyMarkers.splice(idx, 1);
      renderBodyMarkers();
      return;
    }

    const rect = bodyMapContainer.getBoundingClientRect();
    const xPercent = ((e.clientX - rect.left) / rect.width) * 100;
    const yPercent = ((e.clientY - rect.top) / rect.height) * 100;

    bodyMarkers.push({ x: xPercent, y: yPercent, color: activeMarkerColor });
    renderBodyMarkers();
  });

  document.getElementById('btn-clear-markers').addEventListener('click', () => {
    bodyMarkers = [];
    renderBodyMarkers();
  });

  function renderBodyMarkers() {
    markersLayer.innerHTML = '';
    bodyMarkers.forEach((m, index) => {
      const dot = document.createElement('div');
      dot.className = 'body-marker';
      dot.style.left = `${m.x}%`;
      dot.style.top = `${m.y}%`;
      dot.style.backgroundColor = m.color;
      dot.dataset.index = index;
      dot.title = 'Toca para eliminar marca';
      markersLayer.appendChild(dot);
    });
  }

  // ================= GESTIÓN DE PACIENTES (CRUD) =================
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
    bodyMarkers = [];
    renderBodyMarkers();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    hasSignature = false;
    setDefaultDates();
    saveStatus.textContent = 'Ficha nueva';
    renderPatientList(searchInput.value);
  }

  function saveCurrentPatient() {
    const nombreVal = fieldNombre.value.trim();
    if (!nombreVal) {
      alert('Por favor, introduce al menos el Nombre del paciente en la Cara 1.');
      tabBtns[0].click();
      fieldNombre.focus();
      return;
    }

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
      bodyMarkers: bodyMarkers,
      lopdComunicaciones: lopdRadio ? lopdRadio.value : '',
      lopdNombre: fieldLopdNombre.value || nombreVal,
      lopdDni: fieldLopdDni.value,
      lopdLugar: fieldLopdLugar.value,
      lopdDia: fieldLopdDia.value,
      lopdMes: fieldLopdMes.value,
      lopdAnio: fieldLopdAnio.value,
      signatureData: hasSignature ? canvas.toDataURL('image/png') : null,
      updatedAt: new Date().toISOString()
    };

    const existingIndex = patients.findIndex((p) => p.id === patientData.id);
    if (existingIndex >= 0) {
      patients[existingIndex] = patientData;
    } else {
      patients.unshift(patientData);
    }

    currentPatientId = patientData.id;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(patients));
    saveStatus.textContent = '✓ Guardado';
    renderPatientList(searchInput.value);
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

    // Contraindicaciones
    document.querySelectorAll('input[name="contra"]').forEach((chk) => {
      chk.checked = (p.contraindicaciones || []).includes(chk.value);
    });

    // Mapa corporal
    bodyMarkers = p.bodyMarkers ? [...p.bodyMarkers] : [];
    renderBodyMarkers();

    // LOPD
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

    // Firma
    resizeSignatureCanvas(false);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    hasSignature = false;
    if (p.signatureData) {
      const img = new Image();
      img.onload = () => {
        resizeSignatureCanvas(false);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        hasSignature = true;
      };
      img.src = p.signatureData;
    }

    saveStatus.textContent = 'Ficha cargada';
    renderPatientList(searchInput.value);
  }

  function deleteCurrentPatient() {
    if (!currentPatientId) {
      newPatientForm();
      return;
    }
    if (!confirm('¿Seguro que deseas eliminar esta ficha de paciente?')) return;

    patients = patients.filter((p) => p.id !== currentPatientId);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(patients));
    newPatientForm();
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

  // ================= EXPORTAR / IMPORTAR COPIA JSON =================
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
    reader.onload = (event) => {
      try {
        const imported = JSON.parse(event.target.result);
        if (Array.isArray(imported)) {
          patients = imported;
          localStorage.setItem(STORAGE_KEY, JSON.stringify(patients));
          newPatientForm();
          alert(`Se han importado ${patients.length} fichas correctamente.`);
        } else {
          alert('El archivo no tiene un formato válido.');
        }
      } catch (err) {
        alert('Error al leer el archivo JSON.');
      }
    };
    reader.readAsText(file);
  });

  // Eventos principales
  document.getElementById('btn-new-patient').addEventListener('click', newPatientForm);
  document.getElementById('btn-save').addEventListener('click', saveCurrentPatient);
  document.getElementById('btn-delete').addEventListener('click', deleteCurrentPatient);
  document.getElementById('btn-print').addEventListener('click', () => window.print());
  searchInput.addEventListener('input', (e) => renderPatientList(e.target.value));

  // Inicializar aplicación
  newPatientForm();
});