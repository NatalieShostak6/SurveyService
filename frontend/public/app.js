/**
 * SurveyService — клієнтська частина.
 *
 * Жодної збірки: nginx роздає цей файл як є і проксіює /api/* на обидва
 * бекенд-сервіси, тож браузер не знає, що за адресами стоять різні контейнери.
 */

const API = {
  polls: '/api/polls',
  votes: '/api/votes',
  results: '/api/results',
  healthPoll: '/api/health/poll',
  healthVote: '/api/health/vote',
  // Лабораторна робота №3: версії сервісів для демонстрації rolling update
  versionPoll: '/api/version/poll',
  versionVote: '/api/version/vote',
  versionUi: '/version.json',
};

const els = {
  form: document.getElementById('create-form'),
  question: document.getElementById('question'),
  optionsList: document.getElementById('options-list'),
  addOption: document.getElementById('add-option'),
  createStatus: document.getElementById('create-status'),
  listStatus: document.getElementById('list-status'),
  pollsList: document.getElementById('polls-list'),
  healthPoll: document.getElementById('health-poll'),
  healthVote: document.getElementById('health-vote'),
  versions: document.getElementById('versions'),
  appVersion: document.getElementById('app-version'),
};

const MAX_OPTIONS = 10;

async function request(url, options = {}) {
  const response = await fetch(url, {
    headers: { 'content-type': 'application/json' },
    ...options,
  });

  const text = await response.text();
  const body = text ? JSON.parse(text) : null;

  if (!response.ok) {
    const error = new Error(body?.error ?? `Помилка ${response.status}`);
    error.status = response.status;
    throw error;
  }
  return body;
}

function setStatus(element, message, kind = '') {
  element.textContent = message;
  element.className = `status ${kind}`.trim();
}

/* ---------- форма створення ---------- */

function addOptionRow(value = '') {
  if (els.optionsList.children.length >= MAX_OPTIONS) return;

  const row = document.createElement('div');
  row.className = 'option-row';

  const input = document.createElement('input');
  input.type = 'text';
  input.maxLength = 120;
  input.placeholder = `Варіант ${els.optionsList.children.length + 1}`;
  input.value = value;

  const remove = document.createElement('button');
  remove.type = 'button';
  remove.textContent = '×';
  remove.title = 'Прибрати варіант';
  remove.addEventListener('click', () => {
    if (els.optionsList.children.length > 2) row.remove();
  });

  row.append(input, remove);
  els.optionsList.append(row);
  els.addOption.disabled = els.optionsList.children.length >= MAX_OPTIONS;
}

els.addOption.addEventListener('click', () => addOptionRow());

els.form.addEventListener('submit', async (event) => {
  event.preventDefault();

  const submit = els.form.querySelector('button[type="submit"]');
  const options = [...els.optionsList.querySelectorAll('input')]
    .map((input) => input.value.trim())
    .filter(Boolean);

  submit.disabled = true;
  setStatus(els.createStatus, 'Створюю…');

  try {
    await request(API.polls, {
      method: 'POST',
      body: JSON.stringify({ question: els.question.value, options }),
    });

    els.form.reset();
    els.optionsList.replaceChildren();
    addOptionRow();
    addOptionRow();
    setStatus(els.createStatus, 'Опитування створено', 'success');
    await loadPolls();
  } catch (error) {
    setStatus(els.createStatus, error.message, 'error');
  } finally {
    submit.disabled = false;
  }
});

/* ---------- список опитувань ---------- */

function renderResults(container, results) {
  const wrapper = document.createElement('div');

  for (const option of results.options) {
    const row = document.createElement('div');
    row.className = 'result-row';

    const label = document.createElement('div');
    label.className = 'result-label';

    const text = document.createElement('span');
    text.textContent = option.text;

    const count = document.createElement('span');
    count.className = 'result-count';
    count.textContent = `${option.percentage}% · ${option.votes}`;

    label.append(text, count);

    const bar = document.createElement('div');
    bar.className = 'bar';
    const fill = document.createElement('span');
    fill.style.width = `${option.percentage}%`;
    bar.append(fill);

    row.append(label, bar);
    wrapper.append(row);
  }

  const footer = document.createElement('div');
  footer.className = 'poll-footer';

  const total = document.createElement('span');
  total.textContent = `Усього голосів: ${results.total}`;

  const back = document.createElement('button');
  back.type = 'button';
  back.className = 'link-button';
  back.textContent = 'Повернутись до голосування';
  back.addEventListener('click', () => renderPollCard(container, results.pollId));

  footer.append(total, back);
  wrapper.append(footer);

  container.replaceChildren(wrapper);
}

async function showResults(container, pollId) {
  try {
    const results = await request(`${API.results}/${pollId}`);
    renderResults(container, results);
  } catch (error) {
    const message = document.createElement('p');
    message.className = 'status error';
    message.textContent = error.message;
    container.replaceChildren(message);
  }
}

async function vote(container, pollId, optionId, buttons) {
  for (const button of buttons) button.disabled = true;

  try {
    await request(API.votes, {
      method: 'POST',
      body: JSON.stringify({ pollId, optionId }),
    });
    await showResults(container, pollId);
  } catch (error) {
    const message = document.createElement('p');
    message.className = 'status error';
    message.textContent = error.message;
    container.append(message);

    // Повторний голос — показуємо результати, голосувати все одно не можна
    if (error.status === 409) {
      setTimeout(() => showResults(container, pollId), 1200);
    } else {
      for (const button of buttons) button.disabled = false;
    }
  }
}

async function renderPollCard(container, pollId) {
  const poll = await request(`${API.polls}/${pollId}`);
  const body = document.createElement('div');
  const buttons = [];

  for (const option of poll.options) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'choice';
    button.textContent = option.text;
    button.addEventListener('click', () => vote(body, pollId, option.id, buttons));
    buttons.push(button);
    body.append(button);
  }

  const footer = document.createElement('div');
  footer.className = 'poll-footer';

  const hint = document.createElement('span');
  hint.textContent = 'Один голос з пристрою';

  const showResultsButton = document.createElement('button');
  showResultsButton.type = 'button';
  showResultsButton.className = 'link-button';
  showResultsButton.textContent = 'Показати результати';
  showResultsButton.addEventListener('click', () => showResults(body, pollId));

  footer.append(hint, showResultsButton);
  body.append(footer);

  container.replaceChildren(body);
}

async function loadPolls() {
  setStatus(els.listStatus, 'Завантаження…');

  try {
    const polls = await request(API.polls);

    if (polls.length === 0) {
      setStatus(els.listStatus, 'Опитувань ще немає — створіть перше.');
      els.pollsList.replaceChildren();
      return;
    }

    setStatus(els.listStatus, '');
    els.pollsList.replaceChildren();

    for (const poll of polls) {
      const item = document.createElement('li');
      item.className = 'poll-card';

      const title = document.createElement('h3');
      title.textContent = poll.question;

      const meta = document.createElement('p');
      meta.className = 'poll-meta';
      meta.textContent = new Date(poll.createdAt).toLocaleString('uk-UA');

      const body = document.createElement('div');
      body.textContent = 'Завантаження…';

      item.append(title, meta, body);
      els.pollsList.append(item);

      renderPollCard(body, poll.id).catch(() => {
        body.textContent = 'Не вдалося завантажити варіанти';
      });
    }
  } catch (error) {
    setStatus(els.listStatus, `Не вдалося завантажити: ${error.message}`, 'error');
  }
}

/* ---------- стан сервісів ---------- */

async function checkHealth(url, element, label) {
  try {
    const body = await request(url);
    element.textContent = `${label}: ${body.status}`;
    element.className = 'health up';
  } catch {
    element.textContent = `${label}: недоступний`;
    element.className = 'health down';
  }
}

function refreshHealth() {
  checkHealth(API.healthPoll, els.healthPoll, 'poll-api');
  checkHealth(API.healthVote, els.healthVote, 'vote-api');
}

/* ---------- версії сервісів (лабораторна робота №3) ---------- */

/**
 * Опитує версії всіх трьох сервісів і показує їх у підвалі сторінки.
 * Під час rolling update оновлення видно без перезавантаження сторінки:
 * запити потрапляють то на старий, то на новий под.
 */
async function refreshVersions() {
  const sources = [
    { url: API.versionUi, label: 'ui' },
    { url: API.versionPoll, label: 'poll-api' },
    { url: API.versionVote, label: 'vote-api' },
  ];

  const results = await Promise.all(
    sources.map(async ({ url, label }) => {
      try {
        const body = await request(url);
        return { label, version: body.version, pod: body.pod };
      } catch {
        return { label, version: null };
      }
    }),
  );

  els.versions.textContent = results
    .map(({ label, version, pod }) => {
      const where = shortPodName(pod);
      return `${label} ${version ?? '?'}${where ? ` (${where})` : ''}`;
    })
    .join(' · ');
  showAppVersion(results[0].version);
}

/**
 * Версія 1.2.0: який под відповів. Ім'я пода, напр.
 * «surveyservice-poll-api-64b7cb499f-ff9dh», скорочується до двох останніх
 * частин: хеш ReplicaSet (тобто версія шаблону пода) і id пода. Під час
 * canary-релізу видно, що запити потрапляють то на старі, то на нові поди.
 * Статичний version.json пода не повідомляє — для ui нічого не додається.
 */
function shortPodName(pod) {
  if (typeof pod !== 'string' || !pod) return '';
  const parts = pod.split('-');
  return parts.length > 2 ? parts.slice(-2).join('-') : pod;
}

/**
 * Лабораторна робота №5: версія інтерфейсу — бейдж поруч із заголовком.
 * Після оновлення через Argo CD нову версію видно одразу вгорі сторінки.
 * Випущена версія (1.1.0) показується як «v1.1.0», збірка з main — як є.
 */
function showAppVersion(version) {
  if (!version) return;
  els.appVersion.textContent = /^\d+\.\d+\.\d+$/.test(version) ? `v${version}` : version;
  els.appVersion.hidden = false;
}

/* ---------- старт ---------- */

addOptionRow();
addOptionRow();
loadPolls();
refreshHealth();
refreshVersions();
setInterval(refreshHealth, 15_000);
// Частіше за health: під час rolling update цікаво бачити зміну версії
setInterval(refreshVersions, 5_000);
