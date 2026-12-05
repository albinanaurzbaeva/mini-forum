let token = localStorage.getItem('forum_token') || null;
let currentUser = JSON.parse(localStorage.getItem('forum_user') || 'null');
let activeTopicId = null;
let currentPage = 1;
const PAGE_LIMIT = 5;

const alertBox = document.querySelector('#alert-box');
const userPanel = document.querySelector('#user-panel');
const authSection = document.querySelector('#auth-section');
const newTopicCard = document.querySelector('#new-topic-card');
const replyCard = document.querySelector('#reply-card');
const topicsView = document.querySelector('#topics-view');
const topicDetailView = document.querySelector('#topic-detail-view');

function showAlert(msg) {
  alertBox.textContent = msg;
  alertBox.classList.remove('hidden');
}

function hideAlert() {
  alertBox.classList.add('hidden');
}

function formatDate(isoStr) {
  return new Date(isoStr).toLocaleString('ru-RU');
}

// Вспомогательная обёртка для запросов с JWT
async function apiFetch(url, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (options.body) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  const res = await fetch(url, { ...options, headers });
  if (res.status === 204) return null;

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || `Ошибка HTTP ${res.status}`);
  }
  return data;
}

// Обновление шапки и видимости форм в зависимости от авторизации
function updateAuthUI() {
  userPanel.innerHTML = '';
  if (currentUser) {
    const nameSpan = document.createElement('span');
    nameSpan.textContent = `Вы вошли как: ${currentUser.username}`;
    userPanel.append(nameSpan);

    if (currentUser.is_admin) {
      const badge = document.createElement('span');
      badge.className = 'badge-admin';
      badge.textContent = 'Модератор';
      userPanel.append(badge);
    }

    const logoutBtn = document.createElement('button');
    logoutBtn.className = 'btn btn-secondary btn-sm';
    logoutBtn.textContent = 'Выйти';
    logoutBtn.addEventListener('click', logout);
    userPanel.append(logoutBtn);

    authSection.classList.add('hidden');
    newTopicCard.classList.remove('hidden');
    replyCard.classList.remove('hidden');
  } else {
    const guestSpan = document.createElement('span');
    guestSpan.textContent = 'Режим гостя (только чтение)';
    userPanel.append(guestSpan);

    authSection.classList.remove('hidden');
    newTopicCard.classList.add('hidden');
    replyCard.classList.add('hidden');
  }
}

function setSession(data) {
  token = data.token;
  currentUser = data.user;
  localStorage.setItem('forum_token', token);
  localStorage.setItem('forum_user', JSON.stringify(currentUser));
  updateAuthUI();
  if (activeTopicId) {
    openTopic(activeTopicId, currentPage);
  } else {
    loadTopics();
  }
}

function logout() {
  token = null;
  currentUser = null;
  localStorage.removeItem('forum_token');
  localStorage.removeItem('forum_user');
  updateAuthUI();
  if (activeTopicId) {
    openTopic(activeTopicId, currentPage);
  } else {
    loadTopics();
  }
}

// Регистрация и вход
document.querySelector('#register-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  hideAlert();
  try {
    const data = await apiFetch('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        username: document.querySelector('#reg-username').value,
        password: document.querySelector('#reg-password').value,
      }),
    });
    e.target.reset();
    setSession(data);
  } catch (err) {
    showAlert(err.message);
  }
});

document.querySelector('#login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  hideAlert();
  try {
    const data = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        username: document.querySelector('#login-username').value,
        password: document.querySelector('#login-password').value,
      }),
    });
    e.target.reset();
    setSession(data);
  } catch (err) {
    showAlert(err.message);
  }
});

// Загрузка списка тем
async function loadTopics() {
  hideAlert();
  activeTopicId = null;
  topicsView.classList.remove('hidden');
  topicDetailView.classList.add('hidden');

  try {
    const topics = await apiFetch('/api/topics');
    const list = document.querySelector('#topics-list');
    list.innerHTML = '';

    if (topics.length === 0) {
      const empty = document.createElement('p');
      empty.textContent = 'Тем пока нет. Создайте первую!';
      list.append(empty);
      return;
    }

    for (const topic of topics) {
      const item = document.createElement('div');
      item.className = 'topic-item';
      item.addEventListener('click', () => openTopic(topic.id, 1));

      const left = document.createElement('div');
      const title = document.createElement('div');
      title.className = 'topic-title';
      title.textContent = topic.title;

      const meta = document.createElement('div');
      meta.className = 'meta';
      meta.textContent = `Автор: ${topic.author_name} • Последняя активность: ${formatDate(topic.last_activity_at)}`;

      left.append(title, meta);

      const count = document.createElement('div');
      count.className = 'meta';
      count.textContent = `Сообщений: ${topic.posts_count}`;

      item.append(left, count);
      list.append(item);
    }
  } catch (err) {
    showAlert(err.message);
  }
}

// Создание новой темы
document.querySelector('#create-topic-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  hideAlert();
  try {
    const topic = await apiFetch('/api/topics', {
      method: 'POST',
      body: JSON.stringify({
        title: document.querySelector('#topic-title').value,
        content: document.querySelector('#topic-content').value,
      }),
    });
    e.target.reset();
    openTopic(topic.id, 1);
  } catch (err) {
    showAlert(err.message);
  }
});

// Открытие темы и постраничный вывод сообщений
async function openTopic(topicId, page = 1) {
  hideAlert();
  activeTopicId = topicId;
  currentPage = page;

  topicsView.classList.add('hidden');
  topicDetailView.classList.remove('hidden');

  try {
    const data = await apiFetch(`/api/topics/${topicId}/posts?page=${page}&limit=${PAGE_LIMIT}`);
    document.querySelector('#detail-topic-title').textContent = data.topic.title;
    document.querySelector('#detail-topic-meta').textContent =
      `Автор темы: ${data.topic.author_name} • Создана: ${formatDate(data.topic.created_at)}`;

    renderPosts(data.posts);
    renderPagination(data.pagination);
  } catch (err) {
    showAlert(err.message);
  }
}

function renderPosts(posts) {
  const list = document.querySelector('#posts-list');
  list.innerHTML = '';

  for (const post of posts) {
    const card = document.createElement('div');
    card.className = 'post-card';

    const header = document.createElement('div');
    header.className = 'post-header';

    const author = document.createElement('strong');
    author.textContent = post.author_name;

    const date = document.createElement('span');
    date.textContent = post.updated_at
      ? `${formatDate(post.created_at)} (изм. ${formatDate(post.updated_at)})`
      : formatDate(post.created_at);

    header.append(author, date);

    const content = document.createElement('div');
    content.className = 'post-content';
    content.textContent = post.content;

    const footer = document.createElement('div');
    footer.className = 'post-footer';

    // Кнопка «Нравится» (доп. задание)
    const likeBtn = document.createElement('button');
    likeBtn.className = `btn btn-sm btn-like ${post.liked_by_me ? 'liked' : ''}`;
    likeBtn.textContent = `♥ Нравится (${post.likes_count})`;
    likeBtn.addEventListener('click', () => toggleLike(post.id));
    footer.append(likeBtn);

    const isOwner = currentUser && currentUser.id === post.author_id;
    const isAdmin = currentUser && currentUser.is_admin;

    if (isOwner) {
      const editBtn = document.createElement('button');
      editBtn.className = 'btn btn-sm btn-warning';
      editBtn.textContent = 'Редактировать';
      editBtn.addEventListener('click', () => startEditPost(card, content, post));
      footer.append(editBtn);
    }

    if (isOwner || isAdmin) {
      const delBtn = document.createElement('button');
      delBtn.className = 'btn btn-sm btn-danger';
      delBtn.textContent = isOwner ? 'Удалить' : 'Удалить (модератор)';
      delBtn.addEventListener('click', () => deletePost(post.id));
      footer.append(delBtn);
    }

    card.append(header, content, footer);
    list.append(card);
  }
}

function renderPagination({ page, totalPages }) {
  const bar = document.querySelector('#pagination-bar');
  bar.innerHTML = '';
  if (totalPages <= 1) return;

  const prevBtn = document.createElement('button');
  prevBtn.className = 'btn btn-secondary btn-sm';
  prevBtn.textContent = '← Предыдущая';
  prevBtn.disabled = page <= 1;
  prevBtn.addEventListener('click', () => openTopic(activeTopicId, page - 1));

  const info = document.createElement('span');
  info.textContent = `Страница ${page} из ${totalPages}`;

  const nextBtn = document.createElement('button');
  nextBtn.className = 'btn btn-secondary btn-sm';
  nextBtn.textContent = 'Следующая →';
  nextBtn.disabled = page >= totalPages;
  nextBtn.addEventListener('click', () => openTopic(activeTopicId, page + 1));

  bar.append(prevBtn, info, nextBtn);
}

// Добавление ответа
document.querySelector('#reply-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  hideAlert();
  try {
    await apiFetch(`/api/topics/${activeTopicId}/posts`, {
      method: 'POST',
      body: JSON.stringify({
        content: document.querySelector('#reply-content').value,
      }),
    });
    e.target.reset();
    openTopic(activeTopicId, currentPage);
  } catch (err) {
    showAlert(err.message);
  }
});

// Редактирование сообщения
function startEditPost(card, contentEl, post) {
  const textarea = document.createElement('textarea');
  textarea.rows = 3;
  textarea.value = post.content;
  textarea.className = 'mb-1';

  const saveBtn = document.createElement('button');
  saveBtn.className = 'btn btn-sm btn-success';
  saveBtn.textContent = 'Сохранить';

  const cancelBtn = document.createElement('button');
  cancelBtn.className = 'btn btn-sm btn-secondary';
  cancelBtn.textContent = 'Отмена';

  const editControls = document.createElement('div');
  editControls.className = 'post-footer';
  editControls.append(saveBtn, cancelBtn);

  contentEl.replaceWith(textarea, editControls);

  cancelBtn.addEventListener('click', () => openTopic(activeTopicId, currentPage));
  saveBtn.addEventListener('click', async () => {
    hideAlert();
    try {
      await apiFetch(`/api/posts/${post.id}`, {
        method: 'PUT',
        body: JSON.stringify({ content: textarea.value }),
      });
      openTopic(activeTopicId, currentPage);
    } catch (err) {
      showAlert(err.message);
    }
  });
}

// Удаление сообщения
async function deletePost(postId) {
  hideAlert();
  try {
    await apiFetch(`/api/posts/${postId}`, { method: 'DELETE' });
    openTopic(activeTopicId, currentPage);
  } catch (err) {
    showAlert(err.message);
  }
}

// Лайк сообщения
async function toggleLike(postId) {
  if (!currentUser) {
    showAlert('Войдите в аккаунт, чтобы оценивать сообщения');
    return;
  }
  hideAlert();
  try {
    await apiFetch(`/api/posts/${postId}/like`, { method: 'POST' });
    openTopic(activeTopicId, currentPage);
  } catch (err) {
    showAlert(err.message);
  }
}

document.querySelector('#back-to-topics-btn').addEventListener('click', loadTopics);
document.querySelector('#logo-btn').addEventListener('click', loadTopics);

updateAuthUI();
loadTopics();