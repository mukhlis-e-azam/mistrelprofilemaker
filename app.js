(() => {
  'use strict';

  const DATA_KEY = 'mistrel-profile-maker:data:v1';
  const THEME_KEY = 'mistrel-profile-maker:theme';
  const VIEW_KEY = 'mistrel-profile-maker:view';
  const DEFAULT_CATEGORIES = [
    { id: 'cat-family', name: 'Family', color: '#8b5cf6' },
    { id: 'cat-friends', name: 'Friends', color: '#06b6d4' },
    { id: 'cat-work', name: 'Work', color: '#f59e0b' }
  ];

  const state = {
    categories: [],
    profiles: [],
    search: '',
    categoryFilter: 'all',
    sort: 'recent',
    view: 'grid',
    formImage: '',
    detailsId: null,
    zoomScale: 1,
    pendingImport: null,
    confirmResolve: null
  };

  const byId = (id) => document.getElementById(id);
  const icon = (name) => `<svg class="icon" aria-hidden="true"><use href="#icon-${name}"></use></svg>`;

  function createId(prefix) {
    if (globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') {
      return `${prefix}-${globalThis.crypto.randomUUID()}`;
    }
    return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }

  function escapeHTML(value) {
    return String(value ?? '').replace(/[&<>'"]/g, (character) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      "'": '&#39;',
      '"': '&quot;'
    })[character]);
  }

  function cleanText(value, maxLength = 240) {
    return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
  }

  function safeColor(value) {
    return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value : '#6366f1';
  }

  function safeImage(value) {
    if (typeof value !== 'string' || value.length > 3500000) return '';
    return /^data:image\/(?:png|jpe?g|webp|gif);base64,[a-z0-9+/=\r\n]+$/i.test(value) ? value : '';
  }

  function validDateString(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(`${value}T00:00:00`);
    return !Number.isNaN(date.getTime()) &&
      date.getFullYear() === Number(value.slice(0, 4)) &&
      date.getMonth() === Number(value.slice(5, 7)) - 1 &&
      date.getDate() === Number(value.slice(8, 10));
  }

  function validTimestamp(value) {
    return typeof value === 'string' && !Number.isNaN(Date.parse(value));
  }

  function todayString() {
    const now = new Date();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    return `${now.getFullYear()}-${month}-${day}`;
  }

  function addMonthsClamped(date, months) {
    const target = new Date(date.getFullYear(), date.getMonth() + months, 1);
    const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
    target.setDate(Math.min(date.getDate(), lastDay));
    return target;
  }

  function calculateAge(dob) {
    if (!validDateString(dob)) return null;
    const birth = new Date(`${dob}T00:00:00`);
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    if (birth > now) return null;

    let totalMonths = (now.getFullYear() - birth.getFullYear()) * 12 + now.getMonth() - birth.getMonth();
    let anchor = addMonthsClamped(birth, totalMonths);
    if (anchor > now) {
      totalMonths -= 1;
      anchor = addMonthsClamped(birth, totalMonths);
    }

    const days = Math.round((now.getTime() - anchor.getTime()) / 86400000);
    return {
      years: Math.floor(totalMonths / 12),
      months: totalMonths % 12,
      days
    };
  }

  function plural(value, singular, pluralForm = `${singular}s`) {
    return `${value} ${value === 1 ? singular : pluralForm}`;
  }

  function formatAgeShort(age) {
    if (!age) return '';
    if (age.years > 0) return `${age.years}y ${age.months}m`;
    if (age.months > 0) return `${age.months}m ${age.days}d`;
    return `${age.days}d`;
  }

  function formatAgeLong(age) {
    if (!age) return '';
    const parts = [];
    if (age.years > 0) parts.push(plural(age.years, 'year'));
    if (age.months > 0) parts.push(plural(age.months, 'month'));
    if (age.days > 0 || parts.length === 0) parts.push(plural(age.days, 'day'));
    return parts.join(', ');
  }

  function formatDate(value) {
    if (!validDateString(value)) return '';
    return new Intl.DateTimeFormat('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    }).format(new Date(`${value}T00:00:00`));
  }

  function initials(name) {
    const parts = cleanText(name, 80).split(/\s+/).filter(Boolean);
    if (parts.length === 0) return '?';
    return parts.slice(0, 2).map((part) => part[0]).join('').toUpperCase();
  }

  function categoryById(id) {
    return state.categories.find((category) => category.id === id);
  }

  function profileById(id) {
    return state.profiles.find((profile) => profile.id === id);
  }

  function showToast(message, type = 'success') {
    const toast = document.createElement('div');
    toast.className = `toast${type === 'error' ? ' toast-error' : ''}`;
    toast.innerHTML = icon(type === 'error' ? 'alert' : 'check');
    const copy = document.createElement('span');
    copy.textContent = message;
    toast.append(copy);
    byId('toastContainer').append(toast);
    window.setTimeout(() => {
      toast.classList.add('removing');
      window.setTimeout(() => toast.remove(), 180);
    }, 3600);
  }

  function saveData() {
    try {
      localStorage.setItem(DATA_KEY, JSON.stringify({
        version: 1,
        categories: state.categories,
        profiles: state.profiles
      }));
    } catch (error) {
      showToast('Browser storage is full. Export a backup and remove large photos.', 'error');
    }
  }

  function loadData() {
    let loaded = false;
    let storedRaw = null;
    try {
      storedRaw = localStorage.getItem(DATA_KEY);
      const raw = storedRaw;
      if (raw) {
        const data = JSON.parse(raw);
        if (data && Array.isArray(data.categories) && Array.isArray(data.profiles)) {
          const categoryIds = new Set();
          state.categories = data.categories.map((category) => {
            if (!category || typeof category.name !== 'string' || !category.name.trim()) return null;
            let id = typeof category.id === 'string' && category.id ? category.id : createId('cat');
            while (categoryIds.has(id)) id = createId('cat');
            categoryIds.add(id);
            return {
              id,
              name: category.name.trim().slice(0, 40),
              color: safeColor(category.color)
            };
          }).filter(Boolean);

          const profileIds = new Set();
          state.profiles = data.profiles.map((profile) => {
            if (!profile || typeof profile.name !== 'string' || !profile.name.trim()) return null;
            if (typeof profile.categoryId !== 'string' || !categoryIds.has(profile.categoryId)) return null;
            let id = typeof profile.id === 'string' && profile.id ? profile.id : createId('profile');
            while (profileIds.has(id)) id = createId('profile');
            profileIds.add(id);
            return {
              id,
              name: profile.name.trim().slice(0, 80),
              categoryId: profile.categoryId,
              dob: validDateString(profile.dob) ? profile.dob : '',
              phone: cleanText(profile.phone, 40),
              email: cleanText(profile.email, 120),
              occupation: cleanText(profile.occupation, 120),
              address: cleanText(profile.address, 240),
              notes: cleanText(profile.notes, 1000),
              image: safeImage(profile.image),
              createdAt: validTimestamp(profile.createdAt) ? profile.createdAt : new Date().toISOString(),
              updatedAt: validTimestamp(profile.updatedAt) ? profile.updatedAt : new Date().toISOString()
            };
          }).filter(Boolean);
          loaded = true;
        }
      }
    } catch (error) {
      loaded = false;
    }

    if (!loaded) {
      state.categories = DEFAULT_CATEGORIES.map((category) => ({ ...category }));
      state.profiles = [];
      if (storedRaw) showToast('Saved data could not be read. Default categories were restored.', 'error');
    }
  }

  function applyTheme(theme) {
    const resolved = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.dataset.theme = resolved;
    byId('themeLabel').textContent = resolved === 'dark' ? 'Light' : 'Dark';
    byId('themeToggle').setAttribute('aria-label', resolved === 'dark' ? 'Switch to light mode' : 'Switch to dark mode');
  }

  function initTheme() {
    let saved = 'light';
    try {
      saved = localStorage.getItem(THEME_KEY) || 'light';
    } catch (error) {
      saved = 'light';
    }
    applyTheme(saved);
  }

  function openModal(id) {
    const modal = byId(id);
    if (!modal) return;
    modal._lastFocused = document.activeElement;
    modal.classList.add('open');
    modal.setAttribute('aria-hidden', 'false');
    document.body.classList.add('modal-open');
    window.setTimeout(() => {
      const target = modal.querySelector('input:not([type="hidden"]):not([type="file"]), select, textarea, button');
      if (target) target.focus();
    }, 60);
  }

  function closeModal(id) {
    const modal = byId(id);
    if (!modal) return;
    modal.classList.remove('open');
    modal.setAttribute('aria-hidden', 'true');
    if (id === 'confirmModal' && state.confirmResolve) {
      const resolve = state.confirmResolve;
      state.confirmResolve = null;
      resolve(false);
    }
    if (!document.querySelector('.modal.open')) document.body.classList.remove('modal-open');
    if (modal._lastFocused && document.contains(modal._lastFocused)) modal._lastFocused.focus();
  }

  function askConfirmation({ title, message, confirmText = 'Confirm', danger = true }) {
    if (state.confirmResolve) {
      const previous = state.confirmResolve;
      state.confirmResolve = null;
      previous(false);
    }
    return new Promise((resolve) => {
      state.confirmResolve = resolve;
      byId('confirmTitle').textContent = title;
      byId('confirmMessage').textContent = message;
      byId('confirmOkBtn').textContent = confirmText;
      byId('confirmOkBtn').className = `btn ${danger ? 'btn-danger' : 'btn-primary'}`;
      openModal('confirmModal');
    });
  }

  function resolveConfirmation(value) {
    const resolve = state.confirmResolve;
    state.confirmResolve = null;
    closeModal('confirmModal');
    if (resolve) resolve(value);
  }

  function renderStats() {
    const month = new Date().getMonth();
    byId('statTotal').textContent = state.profiles.length;
    byId('statCategories').textContent = state.categories.length;
    byId('statBirthdays').textContent = state.profiles.filter((profile) => {
      return validDateString(profile.dob) && new Date(`${profile.dob}T00:00:00`).getMonth() === month;
    }).length;
    byId('statImages').textContent = state.profiles.filter((profile) => Boolean(profile.image)).length;
  }

  function renderCategoryFilter() {
    const select = byId('categoryFilter');
    if (state.categoryFilter !== 'all' && !categoryById(state.categoryFilter)) state.categoryFilter = 'all';
    select.innerHTML = `<option value="all">All Categories</option>${state.categories.map((category) => {
      return `<option value="${escapeHTML(category.id)}">${escapeHTML(category.name)}</option>`;
    }).join('')}`;
    select.value = state.categoryFilter;
  }

  function renderProfileCategoryOptions() {
    const select = byId('profileCategory');
    const current = select.value;
    select.innerHTML = state.categories.length
      ? state.categories.map((category) => `<option value="${escapeHTML(category.id)}">${escapeHTML(category.name)}</option>`).join('')
      : '<option value="">No categories available</option>';
    if (state.categories.some((category) => category.id === current)) select.value = current;
  }

  function renderCategoryList() {
    const list = byId('categoryList');
    if (state.categories.length === 0) {
      list.innerHTML = '<div class="category-empty">No categories yet. Add your first category above.</div>';
      return;
    }
    list.innerHTML = state.categories.map((category) => {
      const count = state.profiles.filter((profile) => profile.categoryId === category.id).length;
      return `<div class="category-row" data-id="${escapeHTML(category.id)}">
        <span class="category-dot" style="--category-color:${safeColor(category.color)}"></span>
        <span class="category-row-copy"><strong>${escapeHTML(category.name)}</strong><small>${plural(count, 'profile')}</small></span>
        <button class="icon-btn" type="button" data-delete-category="${escapeHTML(category.id)}" aria-label="Delete ${escapeHTML(category.name)}" title="Delete category">${icon('trash')}</button>
      </div>`;
    }).join('');
  }

  function getFilteredProfiles() {
    const query = state.search.trim().toLowerCase();
    const filtered = state.profiles.filter((profile) => {
      if (state.categoryFilter !== 'all' && profile.categoryId !== state.categoryFilter) return false;
      if (!query) return true;
      const category = categoryById(profile.categoryId);
      const haystack = [profile.name, profile.phone, profile.email, profile.occupation, profile.address, profile.notes, category ? category.name : '']
        .join(' ').toLowerCase();
      return haystack.includes(query);
    });

    return filtered.sort((first, second) => {
      if (state.sort === 'name') return first.name.localeCompare(second.name, undefined, { sensitivity: 'base' });
      if (state.sort === 'age-asc' || state.sort === 'age-desc') {
        const firstAge = calculateAge(first.dob);
        const secondAge = calculateAge(second.dob);
        if (!firstAge && !secondAge) return first.name.localeCompare(second.name);
        if (!firstAge) return 1;
        if (!secondAge) return -1;
        const firstTime = new Date(`${first.dob}T00:00:00`).getTime();
        const secondTime = new Date(`${second.dob}T00:00:00`).getTime();
        const difference = state.sort === 'age-asc' ? secondTime - firstTime : firstTime - secondTime;
        return difference || first.name.localeCompare(second.name);
      }
      return new Date(second.createdAt).getTime() - new Date(first.createdAt).getTime();
    });
  }

  function avatarTemplate(profile, large = false) {
    const classes = `avatar${large ? ' avatar-lg' : ''}`;
    if (profile.image) return `<div class="${classes}"><img src="${escapeHTML(profile.image)}" alt="${escapeHTML(profile.name)}"></div>`;
    return `<div class="${classes}">${escapeHTML(initials(profile.name))}</div>`;
  }

  function profileCardTemplate(profile) {
    const category = categoryById(profile.categoryId);
    const color = category ? safeColor(category.color) : '#6366f1';
    const age = calculateAge(profile.dob);
    const meta = [];
    if (age) meta.push(`<div class="meta-row">${icon('cake')}<span>Age ${formatAgeShort(age)}</span></div>`);
    if (profile.phone) meta.push(`<div class="meta-row">${icon('phone')}<span>${escapeHTML(profile.phone)}</span></div>`);
    if (profile.email) meta.push(`<div class="meta-row">${icon('mail')}<span>${escapeHTML(profile.email)}</span></div>`);
    if (profile.occupation) meta.push(`<div class="meta-row">${icon('briefcase')}<span>${escapeHTML(profile.occupation)}</span></div>`);
    if (meta.length === 0) meta.push(`<div class="meta-row">${icon('note')}<span>No extra details yet</span></div>`);

    return `<article class="profile-card" data-id="${escapeHTML(profile.id)}">
      <div class="profile-card-open" data-action="open" role="button" tabindex="0" aria-label="Open ${escapeHTML(profile.name)} details">
        <div class="profile-card-top">
          ${avatarTemplate(profile)}
          <div class="profile-card-heading">
            <h3>${escapeHTML(profile.name)}</h3>
            <span class="category-badge" style="--category-color:${color}">${escapeHTML(category ? category.name : 'Uncategorized')}</span>
          </div>
        </div>
        <div class="profile-card-meta">${meta.join('')}</div>
      </div>
      <div class="profile-card-actions">
        <button class="btn btn-ghost btn-small" type="button" data-action="open">${icon('user')}View</button>
        ${profile.image ? `<button class="btn btn-ghost btn-small" type="button" data-action="zoom" aria-label="Zoom ${escapeHTML(profile.name)} photo" title="Zoom photo">${icon('maximize')}</button>` : ''}
        <button class="btn btn-ghost btn-small" type="button" data-action="edit" aria-label="Edit ${escapeHTML(profile.name)}" title="Edit profile">${icon('edit')}</button>
        <button class="btn btn-ghost btn-small" type="button" data-action="delete" aria-label="Delete ${escapeHTML(profile.name)}" title="Delete profile">${icon('trash')}</button>
      </div>
    </article>`;
  }

  function renderProfiles() {
    const filtered = getFilteredProfiles();
    const grid = byId('profileGrid');
    grid.className = `profile-grid${state.view === 'list' ? ' list' : ''}`;
    byId('resultsCount').textContent = state.profiles.length === filtered.length
      ? plural(filtered.length, 'profile')
      : `${filtered.length} of ${plural(state.profiles.length, 'profile')}`;
    byId('gridViewBtn').setAttribute('aria-pressed', String(state.view === 'grid'));
    byId('listViewBtn').setAttribute('aria-pressed', String(state.view === 'list'));

    if (filtered.length === 0) {
      if (state.profiles.length === 0) {
        grid.innerHTML = `<div class="empty-state">
          <span class="stat-icon stat-icon-primary">${icon('users')}</span>
          <h3>Start your personal directory</h3>
          <p>Add your first Family, Friends, or Work profile with a photo, contact details, and date of birth.</p>
          <button class="btn btn-primary" type="button" data-action="add-profile">${icon('plus')}Add First Profile</button>
        </div>`;
      } else {
        grid.innerHTML = `<div class="empty-state">
          <span class="stat-icon stat-icon-primary">${icon('search')}</span>
          <h3>No matching profiles</h3>
          <p>Try another search or category filter to find the person you need.</p>
          <button class="btn btn-secondary" type="button" data-action="clear-filters">${icon('refresh')}Clear Filters</button>
        </div>`;
      }
      return;
    }
    grid.innerHTML = filtered.map(profileCardTemplate).join('');
  }

  function renderAll() {
    renderStats();
    renderCategoryFilter();
    renderProfileCategoryOptions();
    renderCategoryList();
    renderProfiles();
  }

  function renderImagePreview() {
    const preview = byId('imagePreview');
    if (state.formImage) {
      preview.innerHTML = `<img src="${escapeHTML(state.formImage)}" alt="Profile preview">`;
    } else {
      const name = byId('profileName').value.trim();
      preview.innerHTML = name ? escapeHTML(initials(name)) : icon('user');
    }
    byId('removeImageBtn').hidden = !state.formImage;
  }

  function updateAgePreview() {
    const preview = byId('agePreview');
    const dob = byId('profileDob').value;
    const age = calculateAge(dob);
    if (!dob) {
      preview.classList.remove('has-age');
      preview.innerHTML = `${icon('cake')}<span>Select DOB to calculate age</span>`;
    } else if (!age) {
      preview.classList.remove('has-age');
      preview.innerHTML = `${icon('alert')}<span>Enter a valid date in the past</span>`;
    } else {
      preview.classList.add('has-age');
      preview.innerHTML = `${icon('cake')}<span>${formatAgeLong(age)} old</span>`;
    }
  }

  function openProfileModal(id = null) {
    if (state.categories.length === 0) {
      showToast('Add a category before creating a profile.', 'error');
      openModal('categoryModal');
      return;
    }
    const profile = id ? profileById(id) : null;
    if (id && !profile) return;
    const form = byId('profileForm');
    form.reset();
    byId('profileId').value = profile ? profile.id : '';
    byId('profileModalTitle').textContent = profile ? 'Edit Profile' : 'Add New Profile';
    byId('profileName').value = profile ? profile.name : '';
    byId('profileCategory').value = profile ? profile.categoryId : state.categories[0].id;
    byId('profileDob').value = profile ? profile.dob : '';
    byId('profilePhone').value = profile ? profile.phone : '';
    byId('profileEmail').value = profile ? profile.email : '';
    byId('profileOccupation').value = profile ? profile.occupation : '';
    byId('profileAddress').value = profile ? profile.address : '';
    byId('profileNotes').value = profile ? profile.notes : '';
    byId('imageInput').value = '';
    state.formImage = profile ? profile.image : '';
    renderImagePreview();
    updateAgePreview();
    openModal('profileModal');
  }

  function processImageFile(file) {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      showToast('Please choose a valid image file.', 'error');
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      showToast('Please choose an image smaller than 12 MB.', 'error');
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => showToast('The image could not be read.', 'error');
    reader.onload = () => {
      const image = new Image();
      image.onerror = () => showToast('The image could not be processed.', 'error');
      image.onload = () => {
        const maximum = 1000;
        const scale = Math.min(1, maximum / Math.max(image.naturalWidth, image.naturalHeight));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
        const context = canvas.getContext('2d');
        context.fillStyle = '#ffffff';
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        state.formImage = canvas.toDataURL('image/jpeg', 0.84);
        renderImagePreview();
        showToast('Image resized and ready to save.');
      };
      image.src = reader.result;
    };
    reader.readAsDataURL(file);
  }

  function saveProfile(event) {
    event.preventDefault();
    const id = byId('profileId').value;
    const name = byId('profileName').value.trim();
    const categoryId = byId('profileCategory').value;
    const dob = byId('profileDob').value;
    if (!name) {
      showToast('Profile name is required.', 'error');
      return;
    }
    if (!categoryById(categoryId)) {
      showToast('Please choose a valid category.', 'error');
      return;
    }
    if (dob && (!validDateString(dob) || dob > todayString())) {
      showToast('Date of birth cannot be in the future.', 'error');
      return;
    }

    const values = {
      name,
      categoryId,
      dob,
      phone: byId('profilePhone').value.trim(),
      email: byId('profileEmail').value.trim(),
      occupation: byId('profileOccupation').value.trim(),
      address: byId('profileAddress').value.trim(),
      notes: byId('profileNotes').value.trim(),
      image: state.formImage
    };
    const now = new Date().toISOString();

    if (id && profileById(id)) {
      const index = state.profiles.findIndex((profile) => profile.id === id);
      state.profiles[index] = { ...state.profiles[index], ...values, updatedAt: now };
      showToast('Profile updated successfully.');
    } else {
      state.profiles.push({ id: createId('profile'), ...values, createdAt: now, updatedAt: now });
      showToast('Profile added successfully.');
    }
    saveData();
    closeModal('profileModal');
    renderAll();
  }

  function detailInfoItem(iconName, label, value, href = '') {
    if (!value) return '';
    const content = href
      ? `<a href="${escapeHTML(href)}">${escapeHTML(value)}</a>`
      : `<span>${escapeHTML(value)}</span>`;
    return `<div class="detail-info-item">${icon(iconName)}<div><small>${escapeHTML(label)}</small>${content}</div></div>`;
  }

  function openDetails(id) {
    const profile = profileById(id);
    if (!profile) return;
    state.detailsId = id;
    const category = categoryById(profile.categoryId);
    const age = calculateAge(profile.dob);
    const color = category ? safeColor(category.color) : '#6366f1';
    const avatar = profile.image
      ? `<button class="detail-avatar-button" type="button" data-detail-action="zoom" aria-label="Zoom ${escapeHTML(profile.name)} photo">${avatarTemplate(profile, true)}</button>`
      : avatarTemplate(profile, true);
    const items = [
      detailInfoItem('folder', 'Category', category ? category.name : 'Uncategorized'),
      detailInfoItem('calendar', 'Date of Birth', formatDate(profile.dob)),
      detailInfoItem('cake', 'Calculated Age', age ? `${formatAgeLong(age)} old` : ''),
      detailInfoItem('phone', 'Phone', profile.phone, profile.phone ? `tel:${profile.phone.replace(/[^0-9+]/g, '')}` : ''),
      detailInfoItem('mail', 'Email', profile.email, profile.email ? `mailto:${profile.email}` : ''),
      detailInfoItem('briefcase', 'Company / Occupation', profile.occupation),
      detailInfoItem('map-pin', 'Address', profile.address)
    ].filter(Boolean);

    byId('profileDetails').innerHTML = `<div class="detail-hero">
      ${avatar}
      <h3>${escapeHTML(profile.name)}</h3>
      <span class="category-badge" style="--category-color:${color}">${escapeHTML(category ? category.name : 'Uncategorized')}</span>
    </div>
    <div class="detail-info-grid">${items.join('')}</div>
    ${profile.notes ? `<div class="detail-notes"><strong>${icon('note')}Notes</strong><p>${escapeHTML(profile.notes)}</p></div>` : ''}`;
    openModal('detailsModal');
  }

  async function deleteProfile(id) {
    const profile = profileById(id);
    if (!profile) return;
    const confirmed = await askConfirmation({
      title: 'Delete this profile?',
      message: `${profile.name} will be permanently removed from this browser. Export a backup first if you may need it later.`,
      confirmText: 'Delete Profile'
    });
    if (!confirmed) return;
    state.profiles = state.profiles.filter((item) => item.id !== id);
    if (state.detailsId === id) {
      state.detailsId = null;
      closeModal('detailsModal');
    }
    saveData();
    renderAll();
    showToast('Profile deleted.');
  }

  function openImageZoom(source, name) {
    const image = safeImage(source);
    if (!image) return;
    state.zoomScale = 1;
    byId('zoomImage').src = image;
    byId('zoomImage').alt = `${name} profile photo`;
    byId('imageModalTitle').textContent = `${name} — Photo`;
    byId('zoomViewport').scrollTop = 0;
    byId('zoomViewport').scrollLeft = 0;
    updateZoomControls();
    openModal('imageModal');
  }

  function updateZoomControls() {
    byId('zoomImage').style.width = `${state.zoomScale * 100}%`;
    byId('zoomLevel').textContent = `${Math.round(state.zoomScale * 100)}%`;
    byId('zoomOutBtn').disabled = state.zoomScale <= 0.5;
    byId('zoomInBtn').disabled = state.zoomScale >= 4;
  }

  function changeZoom(amount) {
    state.zoomScale = Math.min(4, Math.max(0.5, Math.round((state.zoomScale + amount) * 100) / 100));
    updateZoomControls();
  }

  function clearFilters() {
    state.search = '';
    state.categoryFilter = 'all';
    byId('searchInput').value = '';
    byId('categoryFilter').value = 'all';
    renderProfiles();
  }

  function exportData() {
    const payload = {
      app: 'Mistrel Profile Maker',
      version: 1,
      exportedAt: new Date().toISOString(),
      categories: state.categories,
      profiles: state.profiles
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `mistrel-profiles-${todayString()}.json`;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('Backup exported as JSON.');
  }

  function validateImport(data) {
    if (!data || typeof data !== 'object' || !Array.isArray(data.categories) || !Array.isArray(data.profiles)) {
      throw new Error('This is not a valid Mistrel Profile Maker backup.');
    }

    const categoryIds = new Set();
    const categories = data.categories.map((category, index) => {
      if (!category || typeof category.name !== 'string' || !category.name.trim()) {
        throw new Error(`Category ${index + 1} is invalid.`);
      }
      let id = typeof category.id === 'string' && category.id ? category.id : createId('cat');
      while (categoryIds.has(id)) id = createId('cat');
      categoryIds.add(id);
      return {
        id,
        name: category.name.trim().slice(0, 40),
        color: safeColor(category.color)
      };
    });

    const profileIds = new Set();
    const profiles = data.profiles.map((profile, index) => {
      if (!profile || typeof profile.name !== 'string' || !profile.name.trim()) {
        throw new Error(`Profile ${index + 1} is invalid.`);
      }
      if (typeof profile.categoryId !== 'string' || !categoryIds.has(profile.categoryId)) {
        throw new Error(`${profile.name} has an invalid category.`);
      }
      if (profile.dob && (!validDateString(profile.dob) || profile.dob > todayString())) {
        throw new Error(`${profile.name} has an invalid date of birth.`);
      }
      let id = typeof profile.id === 'string' && profile.id ? profile.id : createId('profile');
      while (profileIds.has(id)) id = createId('profile');
      profileIds.add(id);
      return {
        id,
        name: profile.name.trim().slice(0, 80),
        categoryId: profile.categoryId,
        dob: profile.dob || '',
        phone: cleanText(profile.phone, 40),
        email: cleanText(profile.email, 120),
        occupation: cleanText(profile.occupation, 120),
        address: cleanText(profile.address, 240),
        notes: cleanText(profile.notes, 1000),
        image: safeImage(profile.image),
        createdAt: validTimestamp(profile.createdAt) ? profile.createdAt : new Date().toISOString(),
        updatedAt: validTimestamp(profile.updatedAt) ? profile.updatedAt : new Date().toISOString()
      };
    });

    return { categories, profiles };
  }

  async function readImportFile(file) {
    if (!file) return;
    if (file.size > 25 * 1024 * 1024) {
      showToast('Please choose a backup smaller than 25 MB.', 'error');
      return;
    }
    try {
      const text = await file.text();
      const imported = validateImport(JSON.parse(text));
      state.pendingImport = { data: imported, fileName: file.name };
      byId('importFileName').textContent = file.name;
      byId('importSummary').textContent = `${plural(imported.profiles.length, 'profile')} and ${plural(imported.categories.length, 'category')} found`;
      document.querySelector('input[name="importMode"][value="merge"]').checked = true;
      openModal('importModal');
    } catch (error) {
      state.pendingImport = null;
      showToast(error instanceof SyntaxError ? 'The selected file is not valid JSON.' : error.message, 'error');
    }
  }

  async function confirmImport() {
    if (!state.pendingImport) return;
    const mode = document.querySelector('input[name="importMode"]:checked').value;
    const imported = state.pendingImport.data;
    if (mode === 'replace') {
      const confirmed = await askConfirmation({
        title: 'Replace all current data?',
        message: 'Your current profiles and categories will be removed. This cannot be undone unless you have another backup.',
        confirmText: 'Replace Data'
      });
      if (!confirmed) return;
      state.categories = imported.categories.map((category) => ({ ...category }));
      state.profiles = imported.profiles.map((profile) => ({ ...profile }));
    } else {
      const categoryMap = new Map();
      imported.categories.forEach((category) => {
        const existing = state.categories.find((item) => item.name.toLowerCase() === category.name.toLowerCase());
        if (existing) {
          categoryMap.set(category.id, existing.id);
        } else {
          const created = { ...category, id: createId('cat') };
          state.categories.push(created);
          categoryMap.set(category.id, created.id);
        }
      });
      imported.profiles.forEach((profile) => {
        let id = profile.id;
        if (profileById(id)) id = createId('profile');
        state.profiles.push({ ...profile, id, categoryId: categoryMap.get(profile.categoryId) });
      });
    }

    state.pendingImport = null;
    state.search = '';
    state.categoryFilter = 'all';
    byId('searchInput').value = '';
    saveData();
    closeModal('importModal');
    renderAll();
    showToast(`Import complete: ${plural(imported.profiles.length, 'profile')} processed.`);
  }

  function bindEvents() {
    byId('themeToggle').addEventListener('click', () => {
      const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
      applyTheme(next);
      try {
        localStorage.setItem(THEME_KEY, next);
      } catch (error) {
        showToast('Theme changed for this session only.', 'error');
      }
    });
    byId('addProfileBtn').addEventListener('click', () => openProfileModal());
    byId('manageCategoriesBtn').addEventListener('click', () => openModal('categoryModal'));
    byId('exportBtn').addEventListener('click', exportData);
    byId('importBtn').addEventListener('click', () => byId('importFileInput').click());
    byId('importFileInput').addEventListener('change', (event) => {
      const file = event.target.files[0];
      event.target.value = '';
      readImportFile(file);
    });
    byId('confirmImportBtn').addEventListener('click', confirmImport);

    byId('searchInput').addEventListener('input', (event) => {
      state.search = event.target.value;
      renderProfiles();
    });
    byId('categoryFilter').addEventListener('change', (event) => {
      state.categoryFilter = event.target.value;
      renderProfiles();
    });
    byId('sortSelect').addEventListener('change', (event) => {
      state.sort = event.target.value;
      renderProfiles();
    });
    byId('gridViewBtn').addEventListener('click', () => {
      state.view = 'grid';
      try { localStorage.setItem(VIEW_KEY, state.view); } catch (error) { }
      renderProfiles();
    });
    byId('listViewBtn').addEventListener('click', () => {
      state.view = 'list';
      try { localStorage.setItem(VIEW_KEY, state.view); } catch (error) { }
      renderProfiles();
    });

    byId('profileGrid').addEventListener('click', (event) => {
      const action = event.target.closest('[data-action]');
      if (!action) return;
      const card = action.closest('.profile-card');
      const id = card ? card.dataset.id : null;
      const profile = id ? profileById(id) : null;
      if (action.dataset.action === 'add-profile') openProfileModal();
      if (action.dataset.action === 'clear-filters') clearFilters();
      if (action.dataset.action === 'open' && profile) openDetails(profile.id);
      if (action.dataset.action === 'edit' && profile) openProfileModal(profile.id);
      if (action.dataset.action === 'delete' && profile) deleteProfile(profile.id);
      if (action.dataset.action === 'zoom' && profile) openImageZoom(profile.image, profile.name);
    });
    byId('profileGrid').addEventListener('keydown', (event) => {
      if ((event.key === 'Enter' || event.key === ' ') && event.target.classList.contains('profile-card-open')) {
        event.preventDefault();
        const card = event.target.closest('.profile-card');
        if (card) openDetails(card.dataset.id);
      }
    });

    byId('profileForm').addEventListener('submit', saveProfile);
    byId('profileName').addEventListener('input', () => {
      if (!state.formImage) renderImagePreview();
    });
    byId('profileDob').addEventListener('input', updateAgePreview);
    byId('imageInput').addEventListener('change', (event) => processImageFile(event.target.files[0]));
    byId('removeImageBtn').addEventListener('click', () => {
      state.formImage = '';
      byId('imageInput').value = '';
      renderImagePreview();
    });

    byId('categoryForm').addEventListener('submit', (event) => {
      event.preventDefault();
      const input = byId('categoryName');
      const name = input.value.trim();
      if (!name) return;
      if (state.categories.some((category) => category.name.toLowerCase() === name.toLowerCase())) {
        showToast('That category already exists.', 'error');
        return;
      }
      state.categories.push({
        id: createId('cat'),
        name,
        color: safeColor(byId('categoryColor').value)
      });
      input.value = '';
      byId('categoryColor').value = '#6366f1';
      saveData();
      renderAll();
      showToast('Category added.');
      input.focus();
    });
    byId('categoryList').addEventListener('click', async (event) => {
      const button = event.target.closest('[data-delete-category]');
      if (!button) return;
      const category = categoryById(button.dataset.deleteCategory);
      if (!category) return;
      const count = state.profiles.filter((profile) => profile.categoryId === category.id).length;
      if (count > 0) {
        showToast(`Move ${plural(count, 'profile')} to another category before deleting ${category.name}.`, 'error');
        return;
      }
      const confirmed = await askConfirmation({
        title: 'Delete this category?',
        message: `${category.name} will be removed. This does not affect any profiles because the category is empty.`,
        confirmText: 'Delete Category'
      });
      if (!confirmed) return;
      state.categories = state.categories.filter((item) => item.id !== category.id);
      if (state.categoryFilter === category.id) state.categoryFilter = 'all';
      saveData();
      renderAll();
      showToast('Category deleted.');
    });

    byId('profileDetails').addEventListener('click', (event) => {
      const button = event.target.closest('[data-detail-action="zoom"]');
      const profile = state.detailsId ? profileById(state.detailsId) : null;
      if (button && profile) openImageZoom(profile.image, profile.name);
    });
    byId('editProfileBtn').addEventListener('click', () => {
      const id = state.detailsId;
      closeModal('detailsModal');
      openProfileModal(id);
    });
    byId('deleteProfileBtn').addEventListener('click', () => {
      if (state.detailsId) deleteProfile(state.detailsId);
    });

    byId('zoomOutBtn').addEventListener('click', () => changeZoom(-0.25));
    byId('zoomInBtn').addEventListener('click', () => changeZoom(0.25));
    byId('zoomResetBtn').addEventListener('click', () => {
      state.zoomScale = 1;
      updateZoomControls();
    });
    byId('zoomViewport').addEventListener('wheel', (event) => {
      event.preventDefault();
      changeZoom(event.deltaY < 0 ? 0.25 : -0.25);
    }, { passive: false });

    byId('confirmOkBtn').addEventListener('click', () => resolveConfirmation(true));
    byId('confirmCancelBtn').addEventListener('click', () => resolveConfirmation(false));
    document.querySelectorAll('[data-close]').forEach((button) => {
      button.addEventListener('click', () => closeModal(button.dataset.close));
    });
    document.querySelectorAll('.modal').forEach((modal) => {
      modal.addEventListener('click', (event) => {
        if (event.target === modal) closeModal(modal.id);
      });
    });
    document.addEventListener('keydown', (event) => {
      const openModals = Array.from(document.querySelectorAll('.modal.open'));
      if (openModals.length === 0) return;
      const topModal = openModals[openModals.length - 1];
      if (event.key === 'Escape') {
        event.preventDefault();
        closeModal(topModal.id);
      }
      if (event.key === 'Tab') {
        const focusable = Array.from(topModal.querySelectorAll('button:not([disabled]), input:not([disabled]):not([type="hidden"]):not([type="file"]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex="0"]'))
          .filter((element) => element.offsetParent !== null);
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    });
  }

  function init() {
    loadData();
    initTheme();
    try {
      state.view = localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'grid';
    } catch (error) {
      state.view = 'grid';
    }
    byId('profileDob').max = todayString();
    bindEvents();
    renderAll();
  }

  init();
})();
