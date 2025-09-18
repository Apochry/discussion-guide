const state = {
  rootNodes: [],
  nodesById: new Map(),
  flatOrder: [],
  sectionColors: new Map(),
  nodeElements: new Map(),
  currentNode: null,
  history: [],
  decisions: new Map(),
  notes: new Map(),
  guideKey: null,
  participantIndex: 1
};

const elements = {
  textarea: document.getElementById('guide-input'),
  generateButton: document.getElementById('generate-button'),
  shareButton: document.getElementById('share-button'),
  guideEditor: document.getElementById('guide-editor'),
  resumeButton: document.getElementById('resume-button'),
  minimizeButton: document.getElementById('minimize-button'),
  saveNotesButton: document.getElementById('save-notes-button'),
  statusMessage: document.getElementById('status-message'),
  reader: document.getElementById('reader'),
  treeContainer: document.getElementById('tree-container'),
  treeSvg: document.getElementById('tree-svg'),
  questionHeading: document.getElementById('question-heading'),
  questionText: document.getElementById('question-text'),
  questionCard: document.getElementById('question-card'),
  branchButtons: document.getElementById('branch-buttons'),
  advanceButton: document.getElementById('advance-button'),
  backButton: document.getElementById('back-button'),
  noteField: document.getElementById('note-field'),
  participantTracker: document.getElementById('participant-tracker'),
  participantCount: document.getElementById('participant-count'),
  prevParticipant: document.getElementById('prev-participant'),
  nextParticipant: document.getElementById('next-participant')
};

const nodeTemplate = document.getElementById('tree-node-template');

function createSectionPalette(index) {
  const hue = (index * 137 + 47) % 360;
  return {
    soft: `hsl(${hue} 85% 89%)`,
    vivid: `hsl(${hue} 74% 65%)`
  };
}

function prettifyLabel(label) {
  if (!label) {
    return 'Option';
  }
  const normalized = label.replace(/\s+/g, ' ').trim();
  return normalized.replace(/\b\w/g, (char) => char.toUpperCase());
}

function createPreviewSnippet(text) {
  if (!text) {
    return '';
  }
  const trimmed = text.trim();
  return trimmed.length > 36 ? `${trimmed.slice(0, 36)}...` : trimmed;
}

function setReaderVisibility(shouldShow) {
  if (shouldShow) {
    elements.reader.classList.remove('hidden');
    document.body.classList.add('reader-active');
    elements.reader.focus?.();
    elements.resumeButton.classList.add('is-hidden');
    elements.minimizeButton.classList.remove('is-hidden');
    if (elements.participantTracker) {
      elements.participantTracker.classList.remove('is-hidden');
    }
  } else {
    saveCurrentNote();
    elements.reader.classList.add('hidden');
    document.body.classList.remove('reader-active');
    if (state.rootNodes.length) {
      elements.resumeButton.classList.remove('is-hidden');
    } else {
      elements.resumeButton.classList.add('is-hidden');
    }
    elements.minimizeButton.classList.add('is-hidden');
  }
  if (elements.saveNotesButton) {
    const showSave = shouldShow && state.rootNodes.length > 0;
    elements.saveNotesButton.classList.toggle('is-hidden', !showSave);
  }
}

function resetState() {
  state.rootNodes = [];
  state.nodesById.clear();
  state.flatOrder = [];
  state.sectionColors.clear();
  state.nodeElements.clear();
  state.currentNode = null;
  state.history = [];
  state.decisions.clear();
  state.notes.clear();
  if (elements.noteField) {
    elements.noteField.value = '';
    elements.noteField.disabled = true;
  }
  if (elements.saveNotesButton) {
    elements.saveNotesButton.classList.add('is-hidden');
  }
}

function displayStatus(message, type = 'error') {
  if (!elements.statusMessage) {
    return;
  }
  elements.statusMessage.textContent = message;
  elements.statusMessage.style.color = type === 'error' ? '#dc2626' : '#16a34a';
}

function parseGuide(rawText) {
  const lines = rawText.split(/\r?\n/);
  const rootNodes = [];
  const stack = [];
  const sections = new Map();
  let idCounter = 0;
  let currentSection = null;
  let currentRoot = null;

  const ensureBranchMetadata = (node) => {
    if (!node.branchChildren) {
      node.branchChildren = new Map();
    }
    if (!node.branchOrder) {
      node.branchOrder = [];
    }
  };

  for (const rawLine of lines) {
    if (!rawLine || !rawLine.trim()) {
      continue;
    }

    const workingLine = rawLine.trimStart();
    const hyphenMatch = workingLine.match(/^(-+)\s*/);
    const indent = hyphenMatch ? hyphenMatch[1].length : 0;
    const contentStart = hyphenMatch ? hyphenMatch[0].length : 0;
    let line = workingLine.slice(contentStart).trim();
    if (!line) {
      continue;
    }

    let branchKey = null;
    let branchLabel = null;
    let branchDisplay = null;
    const bracketMatch = line.match(/^\[(.+?)\]\s*(.*)$/);

    if (bracketMatch) {
      const rawTag = bracketMatch[1].trim();
      const remainder = bracketMatch[2].trim();
      const lowerTag = rawTag.toLowerCase();

      if (lowerTag.startsWith('section')) {
        const descriptor = rawTag.replace(/^section\s*/i, '').trim();
        const label = descriptor ? `Section ${descriptor}` : 'Section';
        currentSection = label;
        if (!sections.has(label)) {
          sections.set(label, createSectionPalette(sections.size));
        }
        continue;
      } else if (lowerTag.startsWith('if ')) {
        const descriptor = rawTag.replace(/^if\s*/i, '').trim();
        if (!descriptor) {
          continue;
        }
        const normalized = descriptor.replace(/\s+/g, ' ').trim();
        branchLabel = normalized;
        branchKey = normalized.toLowerCase();
        branchDisplay = prettifyLabel(normalized);
        line = remainder || '';
      } else if (lowerTag === 'yes' || lowerTag === 'no') {
        const normalized = rawTag.replace(/\s+/g, ' ').trim();
        branchLabel = normalized;
        branchKey = normalized.toLowerCase();
        branchDisplay = prettifyLabel(normalized);
        line = remainder || '';
      }
    }

    if (!line) {
      continue;
    }

    const node = {
      id: `node-${++idCounter}`,
      text: line,
      branchKey,
      branchLabel: branchDisplay,
      rawBranchLabel: branchLabel,
      section: currentSection,
      children: [],
      branchOrder: [],
      branchChildren: new Map(),
      parent: null
    };

    let parent = null;

    if (indent === 0) {
      if (branchKey && currentRoot) {
        parent = currentRoot;
      }
      stack.length = 0;
    } else {
      parent = stack[indent - 1] || null;
      if (!parent && currentRoot) {
        parent = currentRoot;
      }
    }

    if (parent) {
      ensureBranchMetadata(parent);
      node.parent = parent;
      parent.children.push(node);
      if (branchKey) {
        if (!parent.branchChildren.has(branchKey)) {
          parent.branchChildren.set(branchKey, {
            key: branchKey,
            label: branchDisplay || prettifyLabel(branchLabel || branchKey),
            children: []
          });
          parent.branchOrder.push(branchKey);
        }
        parent.branchChildren.get(branchKey).children.push(node);
      }
    } else {
      rootNodes.push(node);
      if (!branchKey) {
        currentRoot = node;
      }
    }

    if (!branchKey && indent === 0) {
      currentRoot = node;
    }

    stack[indent] = node;
    stack.length = indent + 1;
  }

  return { rootNodes, sections };
}

function buildTraversal(rootNodes) {
  const ordered = [];
  const visit = (node) => {
    ordered.push(node);
    for (const child of node.children) {
      visit(child);
    }
  };
  for (const root of rootNodes) {
    visit(root);
  }
  return ordered;
}

function clearTree() {
  elements.treeContainer.innerHTML = '';
  state.nodeElements.clear();
  if (elements.treeSvg) {
    elements.treeSvg.replaceChildren();
  }
}

function renderTree(rootNodes, sectionColors) {
  clearTree();
  if (!rootNodes.length) {
    return;
  }
  const rootList = document.createElement('ul');
  rootList.classList.add('root-list');
  elements.treeContainer.appendChild(rootList);

  const renderNode = (node) => {
    const clone = nodeTemplate.content.cloneNode(true);
    const li = clone.querySelector('.tree-node');
    const dot = clone.querySelector('.node-dot');
    const preview = clone.querySelector('.node-preview');
    const srSpan = clone.querySelector('.sr-only');
    const childrenList = clone.querySelector('.children');

    li.dataset.nodeId = node.id;
    const descriptor = [];
    if (node.branchKey) {
      const label = node.branchLabel || prettifyLabel(node.rawBranchLabel || node.branchKey);
      descriptor.push(`${label} path`);
      dot.dataset.branch = node.branchKey;
    }
    if (node.section) {
      descriptor.push(node.section);
    }
    srSpan.textContent = `${descriptor.join(' · ')}${descriptor.length ? ': ' : ''}${node.text}`;
    dot.setAttribute('aria-label', srSpan.textContent);
    if (preview) {
      preview.textContent = createPreviewSnippet(node.text);
    }

    if (node.section) {
      const palette = sectionColors.get(node.section);
      if (palette) {
        dot.dataset.section = node.section;
        dot.dataset.baseColor = palette.soft;
        dot.dataset.vividColor = palette.vivid;
        dot.style.background = palette.soft;
        dot.style.borderColor = 'transparent';
      }
    }

    state.nodeElements.set(node.id, li);

    if (node.children.length) {
      for (const child of node.children) {
        childrenList.appendChild(renderNode(child));
      }
    } else {
      childrenList.remove();
    }

    return li;
  };

  for (const node of rootNodes) {
    rootList.appendChild(renderNode(node));
  }
  updateTreeStates();
  // Draw SVG connectors after DOM is in place
  document.body.classList.add('svg-lines');
  requestAnimationFrame(drawSvgConnectors);
  // Ensure controls reflect the current node after render
  const focusNode = state.currentNode || state.flatOrder[0] || null;
  if (focusNode) {
    updateNavControls(focusNode);
  }
}

elements.treeContainer.addEventListener('click', (event) => {
  const dot = event.target.closest('.node-dot');
  if (!dot) {
    return;
  }
  const item = dot.closest('.tree-node');
  if (!item) {
    return;
  }
  const node = state.nodesById.get(item.dataset.nodeId);
  if (node) {
    moveToNode(node);
  }
});

function setActiveTreeNode(nodeId) {
  state.nodeElements.forEach((element) => {
    element.classList.remove('active');
    const dot = element.querySelector('.node-dot');
    if (dot) {
      dot.classList.remove('highlight-transition');
      const baseColor = dot.dataset.baseColor;
      if (baseColor) {
        dot.style.background = baseColor;
        dot.style.borderColor = 'transparent';
        dot.style.boxShadow = 'none';
      } else {
        dot.style.background = 'transparent';
        dot.style.borderColor = 'rgba(226, 232, 240, 0.55)';
        dot.style.boxShadow = 'none';
      }
    }
  });
  const active = state.nodeElements.get(nodeId);
  if (active) {
    active.classList.add('active');
    // no inactive state applied
    const dot = active.querySelector('.node-dot');
    if (dot) {
      const vividColor = dot.dataset.vividColor || 'var(--accent)';
      dot.style.background = vividColor;
      dot.style.borderColor = '#f8fafc';
      dot.style.boxShadow = '0 0 0 6px rgba(248, 250, 252, 0.16)';
      dot.classList.add('highlight-transition');
      setTimeout(() => dot.classList.remove('highlight-transition'), 320);
    }
    // Whenever the active node changes, recompute branch buttons immediately
    const node = state.nodesById.get(nodeId);
    if (node) {
      renderBranchButtons(node);
      updateNavControls(node);
    }
    active.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
}

function pruneDecisionsTo(node) {
  const allowed = new Set();
  if (node) {
    allowed.add(node.id);
  }
  let cursor = node ? node.parent : null;
  while (cursor) {
    allowed.add(cursor.id);
    cursor = cursor.parent;
  }
  state.decisions.forEach((_, key) => {
    if (!allowed.has(key)) {
      state.decisions.delete(key);
    }
  });
}

function isNodeAccessible(node) {
  if (!node) {
    return false;
  }
  // Nodes become accessible when either they are unbranched
  // or their parent's decision matches their branchKey
  if (!node.branchKey) {
    return true;
  }
  if (!node.parent) {
    return true;
  }
  return state.decisions.get(node.parent.id) === node.branchKey;
}

function findNextLinear(fromNode) {
  if (!fromNode) {
    return null;
  }

  const child = fromNode.children.find((candidate) => isNodeAccessible(candidate));
  if (child) {
    return child;
  }

  let current = fromNode;
  while (current) {
    const parent = current.parent;
    const collection = parent ? parent.children : state.rootNodes;
    const index = collection.indexOf(current);
    for (let i = index + 1; i < collection.length; i += 1) {
      const candidate = collection[i];
      if (isNodeAccessible(candidate)) {
        return candidate;
      }
    }
    current = parent;
  }

  return null;
}

function renderBranchButtons(node) {
  const container = elements.branchButtons;
  if (!container) {
    return;
  }

  container.innerHTML = '';
  container.classList.add('is-hidden');

  if (!node) {
    container.classList.add('is-hidden');
    return;
  }

  // Always derive directly from the current node's immediate children.
  // This guarantees options reflect exactly the branching available at this node.
  const metaByKey = new Map();
  const insertionOrder = [];
  for (const child of node.children || []) {
    if (!child.branchKey) {
      continue;
    }
    if (!metaByKey.has(child.branchKey)) {
      insertionOrder.push(child.branchKey);
      metaByKey.set(child.branchKey, {
        key: child.branchKey,
        label: child.branchLabel || prettifyLabel(child.branchKey),
        children: [child]
      });
    } else {
      metaByKey.get(child.branchKey).children.push(child);
    }
  }

  if (!insertionOrder.length) {
    container.classList.add('is-hidden');
    return;
  }

  container.classList.remove('is-hidden');

  const selectedKey = state.decisions.get(node.id) || null;

  // Preserve author-specified ordering when possible, otherwise fallback to insertion order
  const order = (Array.isArray(node.branchOrder) && node.branchOrder.length)
    ? node.branchOrder.filter((k) => metaByKey.has(k))
    : insertionOrder;

  for (const branchKey of order) {
    const branchMeta = metaByKey.get(branchKey);
    if (!branchMeta) continue;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'nav-button primary branch-option';
    button.dataset.branchKey = branchKey;
    button.textContent = branchMeta.label || prettifyLabel(branchKey);
    if (!branchMeta.children.length) {
      button.disabled = true;
    }
    if (selectedKey === branchKey) {
      button.classList.add('is-selected');
    }
    button.setAttribute('aria-pressed', selectedKey === branchKey ? 'true' : 'false');
    container.appendChild(button);
  }

  // If the current selection points to a non-existent key (e.g., user went back), clear it
  if (selectedKey && !metaByKey.has(selectedKey)) {
    state.decisions.delete(node.id);
  }
}

function saveCurrentNote() {
  if (!state.currentNode || !elements.noteField) {
    return;
  }
  state.notes.set(state.currentNode.id, elements.noteField.value);
  persistNotes();
}

function updateTreeStates() {
  // No decolouration logic; keep all nodes visually consistent.
  state.nodeElements.forEach((element) => {
    element.classList.remove('inactive', 'completed', 'branch-suppressed', 'available');
  });
}

function updatePresentation(node) {
  if (!node) {
    elements.questionHeading.textContent = 'Guide';
    elements.questionText.textContent = '';
    elements.questionCard.classList.remove('active');
    if (elements.noteField) {
      elements.noteField.value = '';
      elements.noteField.disabled = true;
    }
    return;
  }

  const palette = node.section ? state.sectionColors.get(node.section) : null;

  elements.questionHeading.textContent = node.section || 'Guide';
  elements.questionText.textContent = node.text;
  if (elements.noteField) {
    elements.noteField.disabled = false;
    const note = state.notes.get(node.id) || '';
    if (elements.noteField.value !== note) {
      elements.noteField.value = note;
    }
    // Persist on render to ensure current note stays synced on refresh
    persistNotes();
  }

  elements.questionCard.classList.add('entering');
  requestAnimationFrame(() => {
    elements.questionCard.classList.add('active');
    elements.questionCard.classList.remove('entering');
  });

  if (palette) {
    elements.questionCard.style.background = `linear-gradient(155deg, ${palette.soft} 0%, rgba(255,255,255,0.95) 65%)`;
  } else {
    elements.questionCard.style.background = 'rgba(255,255,255,0.92)';
  }

  setActiveTreeNode(node.id);
  // Recalculate connector positions after visual changes (e.g., active dot scale)
  requestAnimationFrame(syncConnectorVars);
}

function updateNavControls(node) {
  renderBranchButtons(node);

  if (!node) {
    elements.advanceButton.disabled = true;
    elements.advanceButton.classList.add('is-hidden');
    elements.backButton.disabled = true;
    updateTreeStates();
    return;
  }

  const nextNode = findNextLinear(node);
  const canGoBack = state.history.length > 0;

  elements.advanceButton.classList.toggle('is-hidden', !nextNode);
  elements.advanceButton.disabled = !nextNode;
  elements.backButton.disabled = !canGoBack;
  updateTreeStates();
}

function moveToNode(node, options = {}) {
  if (!node) {
    return;
  }
  const { fromHistory = false } = options;
  if (state.currentNode) {
    if (state.currentNode.id === node.id) {
      pruneDecisionsTo(node);
      if (node.branchKey && node.parent) {
        state.decisions.set(node.parent.id, node.branchKey);
      }
      updatePresentation(node);
      renderBranchButtons(node);
      updateNavControls(node);
      return;
    }
    saveCurrentNote();
    if (!fromHistory) {
      state.history.push(state.currentNode);
    }
  }
  state.currentNode = node;
  if (node.branchKey && node.parent) {
    state.decisions.set(node.parent.id, node.branchKey);
  }
  pruneDecisionsTo(node);
  updatePresentation(node);
  renderBranchButtons(node);
  updateNavControls(node);
  updateTreeStates();
}

function handleBranchSelection(branchKey) {
  if (!state.currentNode) {
    return;
  }
  const current = state.currentNode;
  const branchMeta = current.branchChildren.get(branchKey);
  saveCurrentNote();
  state.decisions.set(current.id, branchKey);
  const target = branchMeta && branchMeta.children.length ? branchMeta.children[0] : null;
  if (target) {
    moveToNode(target);
    // Force an immediate refresh of branch options for the new node
    renderBranchButtons(target);
    updateNavControls(target);
  } else {
    // If branchChildren map is missing (fallback path), try to find first child with this branchKey
    const derived = (current.children || []).find((c) => c.branchKey === branchKey);
    if (derived) {
      moveToNode(derived);
      renderBranchButtons(derived);
      updateNavControls(derived);
    } else {
      updateNavControls(current);
      updateTreeStates();
    }
  }
}

function exportNotesAsCSV() {
  if (!state.flatOrder.length || !state.guideKey) {
    displayStatus('Generate a guide before saving notes.');
    return;
  }
  saveCurrentNote();

  const esc = (s) => `"${String(s || '').replace(/"/g, '""')}"`;
  const headers = ['Participant'].concat(state.flatOrder.map((node) => esc(node.text)));

  // Determine participant count and assemble rows for each
  const total = getParticipantCount();
  const rows = [];
  for (let idx = 1; idx <= total; idx += 1) {
    // Load notes for participant idx
    const raw = localStorage.getItem(`notes:${state.guideKey}:p${idx}`);
    const map = new Map();
    if (raw) {
      try {
        const obj = JSON.parse(raw);
        for (const k in obj) map.set(k, obj[k]);
      } catch (_) {}
    }
    const cells = state.flatOrder.map((node) => esc(map.get(node.id) || ''));
    rows.push([esc(idx), ...cells].join(','));
  }

  const csv = `${headers.join(',')}
${rows.join('\n')}`;
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  const timestamp = new Date().toISOString().slice(0, 10);
  link.download = `discussion-notes-${timestamp}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  displayStatus('Notes exported.', 'success');
}

elements.branchButtons.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-branch-key]');
  if (!button || button.disabled) {
    return;
  }
  handleBranchSelection(button.dataset.branchKey);
  // After a decision, recompute controls immediately
  updateNavControls(state.currentNode);
});
elements.advanceButton.addEventListener('click', () => {
  if (!state.currentNode) {
    return;
  }
  const nextNode = findNextLinear(state.currentNode);
  if (nextNode) {
    saveCurrentNote();
    moveToNode(nextNode);
    renderBranchButtons(nextNode);
    updateNavControls(nextNode);
  }
});

elements.backButton.addEventListener('click', () => {
  if (!state.history.length) {
    return;
  }
  saveCurrentNote();
  const previous = state.history.pop();
  moveToNode(previous, { fromHistory: true });
  renderBranchButtons(previous);
  updateNavControls(previous);
});

elements.resumeButton.addEventListener('click', () => {
  if (!state.rootNodes.length) {
    return;
  }
  setReaderVisibility(true);
});

elements.minimizeButton.addEventListener('click', () => {
  setReaderVisibility(false);
});

function prepareGuide() {
  const text = elements.textarea.value.trim();
  if (!text) {
    displayStatus('Please enter a discussion guide before generating.');
    return;
  }

  saveCurrentNote();
  resetState();
  const { rootNodes, sections } = parseGuide(text);

  if (!rootNodes.length) {
    displayStatus('No questions were found. Check your formatting.');
    return;
  }

  state.rootNodes = rootNodes;
  state.sectionColors = sections;
  state.flatOrder = buildTraversal(rootNodes);
  state.nodesById.clear();

  for (const node of state.flatOrder) {
    state.nodesById.set(node.id, node);
  }

  // When invoked via hash on a new tab, still render in-place
  renderTree(rootNodes, state.sectionColors);
  setReaderVisibility(true);
  displayStatus('', 'success');

  // Compute and load persisted notes BEFORE showing first node
  state.guideKey = computeGuideKey(elements.textarea.value || '');
  restoreNotes();
  moveToNode(state.flatOrder[0], { fromHistory: true });
  updateParticipantUI();
}

if (elements.noteField) {
  const debounced = (() => {
    let t = null;
    return () => {
      if (t) cancelAnimationFrame(t);
      t = requestAnimationFrame(() => {
        if (state.currentNode) {
          state.notes.set(state.currentNode.id, elements.noteField.value);
          persistNotes();
        }
      });
    };
  })();
  elements.noteField.addEventListener('input', debounced);
}

if (elements.saveNotesButton) {
  elements.saveNotesButton.addEventListener('click', exportNotesAsCSV);
}

function openPresentationInNewTab() {
  const raw = elements.textarea.value.trim();
  if (!raw) {
    displayStatus('Please enter a discussion guide before generating.');
    return;
  }
  const encoded = encodeURIComponent(btoa(unescape(encodeURIComponent(raw))));
  const base = `${location.origin}${location.pathname}`;
  const url = `${base}#guide=${encoded}`;
  window.open(url, '_blank', 'noopener');
}

elements.generateButton.addEventListener('click', openPresentationInNewTab);

// Share link: encodes the current textarea content into URL hash and copies link
elements.shareButton?.addEventListener('click', async () => {
  const raw = elements.textarea.value || '';
  const encoded = encodeURIComponent(btoa(unescape(encodeURIComponent(raw))));
  const base = `${location.origin}${location.pathname}`;
  const url = `${base}#guide=${encoded}`;

  // Try to write to clipboard
  try {
    await navigator.clipboard.writeText(url);
    // Visual feedback: green flash & text change
    const original = elements.shareButton.textContent;
    elements.shareButton.classList.add('copied');
    elements.shareButton.textContent = 'Copied to clipboard';
    setTimeout(() => {
      elements.shareButton.classList.remove('copied');
      elements.shareButton.textContent = original;
    }, 1200);
  } catch (_) {
    // Fallback: show prompt for manual copy
    window.prompt('Copy this link', url);
  }
});

elements.textarea.addEventListener('keydown', (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'enter') {
    event.preventDefault();
    openPresentationInNewTab();
  }
});

// Provide a friendly starter guide when the page loads
// Also load from URL hash if present (share links)
const loadFromHash = () => {
  const match = location.hash.match(/#guide=([^&]+)/);
  if (!match) return false;
  try {
    const decoded = decodeURIComponent(match[1]);
    const text = decodeURIComponent(escape(atob(decoded)));
    if (text && elements.textarea) {
      elements.textarea.value = text;
      return true;
    }
  } catch (_) {}
  return false;
};

if (!elements.textarea.value.trim()) {
  if (!loadFromHash()) {
  elements.textarea.value = `[section 1] Ball questions
Do you have a ball?
[if yes] What colour is the ball?
-[if green] Why did you pick green?
-[if not green] Was a green ball not good enough for you?
-[if patterned] Tell me about the pattern.
- How big is the ball?
[if no] Why didn't you buy a ball?
- Was the ball too expensive?

[section 2] Wrap-up
How did you feel the interview went?
Did it make you want to buy a ball?`;
  }
}

// If the page loads with a share link, auto-generate the guide for convenience
if (location.hash.includes('#guide=')) {
  setTimeout(() => {
    if (elements.textarea && elements.textarea.value.trim()) {
      prepareGuide();
    }
  }, 0);
}

// Live formatted contenteditable editor
function renderGuidePreview(raw) {
  const host = elements.guideEditor;
  if (!host) return;
  // Capture caret position relative to current line before re-render
  const captureCaret = () => {
    if (document.activeElement !== host) return null;
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return null;
    const range = sel.getRangeAt(0);
    let lineEl = range.startContainer.nodeType === 1
      ? (range.startContainer.closest && range.startContainer.closest('.line'))
      : (range.startContainer.parentElement && range.startContainer.parentElement.closest('.line'));
    if (!lineEl) {
      lineEl = host.children[0] || null;
    }
    const lineIndex = Array.prototype.indexOf.call(host.children, lineEl);
    const r = document.createRange();
    r.selectNodeContents(lineEl);
    r.setEnd(range.startContainer, range.startOffset);
    const container = document.createElement('div');
    container.appendChild(r.cloneContents());
    const offsetInLine = (container.textContent || '').length;
    return { lineIndex, offsetInLine };
  };

  const restoreCaret = (pos) => {
    if (!pos) return;
    const lineEl = host.children[pos.lineIndex] || host.lastChild;
    if (!lineEl) return;
    let remaining = pos.offsetInLine;
    const walker = document.createTreeWalker(lineEl, NodeFilter.SHOW_TEXT, null);
    let node = walker.nextNode();
    while (node) {
      const len = node.textContent.length;
      if (remaining <= len) {
        const range = document.createRange();
        range.setStart(node, Math.max(0, remaining));
        range.collapse(true);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
        return;
      }
      remaining -= len;
      node = walker.nextNode();
    }
    // Fallback to end of line
    const range = document.createRange();
    range.selectNodeContents(lineEl);
    range.collapse(false);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  };

  const caretPos = captureCaret();
  const lines = (raw || '').split(/\r?\n/);
  const out = lines.map((line) => {
    if (!line || !line.trim()) return '<div class="line">\u00A0</div>';
    const trimmed = line.trim();
    const isSection = /^\[\s*section\b[^\]]*\]/i.test(trimmed);

    const escapeHTML = (s) => s.replace(/[&<>]/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));

    // First escape entire line to avoid accidental HTML
    // Do NOT trim for rendering; preserve user spaces
    let safe = escapeHTML(line);

    // Then wrap bracketed segments with <strong> and color if yes/no inside
    safe = safe.replace(/\[[^\]]*\]/g, (m) => {
      let segment = m
        .replace(/(\bif\s+)(yes)\b/i, (__, a, b) => `${a}<span class="if-yes">${b}</span>`)
        .replace(/(\bif\s+)(no)\b/i, (__, a, b) => `${a}<span class="if-no">${b}</span>`);
      return `<strong class="brackets">${segment}</strong>`;
    });

    const cls = isSection ? 'line section' : 'line';
    return `<div class="${cls}">${safe}</div>`;
  }).join('');
  // Update contenteditable with formatted HTML then restore caret to previous logical position
  host.innerHTML = out;
  restoreCaret(caretPos);
}

// Keep hidden textarea in sync for existing logic
const syncFromEditor = () => {
  if (!elements.guideEditor || !elements.textarea) return;
  // Extract plain text from editor by reading textContent
  const text = Array.from(elements.guideEditor.childNodes).map((node) => {
    let t = '';
    if (node.nodeType === Node.ELEMENT_NODE) {
      t = node.textContent || '';
    } else {
      t = String(node.textContent || '');
    }
    // Convert NBSP placeholders back to empty lines
    t = t.replace(/\u00A0/g, '');
    return t;
  }).join('\n');
  elements.textarea.value = text;
};

elements.guideEditor?.addEventListener('input', () => {
  syncFromEditor();
  renderGuidePreview(elements.textarea.value);
});

// Initialize editor from existing textarea value
renderGuidePreview(elements.textarea?.value || '');

// --- Persistent notes per guide (localStorage) ---
function computeGuideKey(text) {
  let h = 5381;
  for (let i = 0; i < text.length; i++) {
    h = ((h << 5) + h) + text.charCodeAt(i);
    h |= 0;
  }
  return 'guide:' + (h >>> 0).toString(16);
}

function persistNotes() {
  try {
    if (!state.guideKey) return;
    const obj = Object.create(null);
    state.notes.forEach((v, k) => { obj[k] = v; });
    const pKey = getParticipantKey();
    localStorage.setItem(`notes:${state.guideKey}:${pKey}`, JSON.stringify(obj));
    localStorage.setItem(`notes:${state.guideKey}:count`, String(getParticipantCount()))
  } catch (_) {}
}

function restoreNotes() {
  try {
    if (!state.guideKey) return;
    const raw = localStorage.getItem(`notes:${state.guideKey}:${getParticipantKey()}`);
    if (!raw) return;
    const obj = JSON.parse(raw);
    state.notes.clear();
    for (const k in obj) {
      state.notes.set(k, obj[k]);
    }
    // Populate current note on next frame after UI is mounted
    requestAnimationFrame(() => {
      if (elements.noteField && state.currentNode) {
        elements.noteField.value = state.notes.get(state.currentNode.id) || '';
      }
    });
  } catch (_) {}
}

// --- Participant switching ---
function getParticipantCount() {
  // Start with stored count
  const v = localStorage.getItem(`notes:${state.guideKey}:count`);
  let n = v ? parseInt(v, 10) : 1;
  if (!Number.isFinite(n) || n <= 0) n = 1;
  // Also scan for existing participant keys to derive max
  try {
    const prefix = `notes:${state.guideKey}:p`;
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i) || '';
      if (key.startsWith(prefix)) {
        const num = parseInt(key.slice(prefix.length), 10);
        if (Number.isFinite(num) && num > n) n = num;
      }
    }
  } catch (_) {}
  return n;
}

function setParticipantIndex(n) {
  state.participantIndex = Math.max(1, n);
  updateParticipantUI();
}

function getParticipantKey() {
  return `p${state.participantIndex || 1}`;
}

function updateParticipantUI() {
  if (!elements.participantTracker || !elements.participantCount) return;
  elements.participantTracker.classList.remove('is-hidden');
  const total = getParticipantCount();
  const current = state.participantIndex || 1;
  elements.participantCount.textContent = `${current} / ${total}`;
  if (elements.nextParticipant) {
    const creating = current >= total;
    elements.nextParticipant.textContent = creating ? '+' : '▶';
    elements.nextParticipant.setAttribute('aria-label', creating ? 'Add participant' : 'Next participant');
  }
}

function goToPrevParticipant() {
  const current = state.participantIndex || 1;
  if (current <= 1) return;
  saveCurrentNote();
  setParticipantIndex(current - 1);
  restoreNotes();
}

function goToNextParticipant() {
  const current = state.participantIndex || 1;
  const total = getParticipantCount();
  saveCurrentNote();
  if (current >= total) {
    localStorage.setItem(`notes:${state.guideKey}:count`, String(total + 1));
    setParticipantIndex(total + 1);
    state.notes.clear();
    if (elements.noteField) elements.noteField.value = '';
    persistNotes();
  } else {
    setParticipantIndex(current + 1);
    restoreNotes();
  }
}

elements.prevParticipant?.addEventListener('click', goToPrevParticipant);
elements.nextParticipant?.addEventListener('click', goToNextParticipant);

updateNavControls(null);

// Precisely align tree connectors to measured dot centers
function drawSvgConnectors() {
  const svg = elements.treeSvg;
  const tree = elements.treeContainer;
  if (!svg || !tree) {
    return;
  }
  svg.replaceChildren();

  const panelRect = svg.parentElement.getBoundingClientRect();
  const addLine = (x1, y1, x2, y2) => {
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    line.setAttribute('x1', String(x1));
    line.setAttribute('y1', String(y1));
    line.setAttribute('x2', String(x2));
    line.setAttribute('y2', String(y2));
    svg.appendChild(line);
  };

  const drawForLevel = (ul, isRoot = false) => {
    const rows = ul.querySelectorAll(':scope > li > .node-row');
    if (!rows.length) return;

    const ulRect = ul.getBoundingClientRect();
    
    if (isRoot) {
      // Root level: just draw short horizontal connectors
      rows.forEach((row) => {
        const dot = row.querySelector('.node-dot');
        if (!dot) return;
        const dotRect = dot.getBoundingClientRect();
        const cy = Math.round(dotRect.top - panelRect.top + dotRect.height / 2) + 0.5;
        const cx = Math.round(dotRect.left - panelRect.left + dotRect.width / 2) + 0.5;
        const startX = Math.round(ulRect.left - panelRect.left + 20) + 0.5; // Short stub from left
        addLine(startX, cy, cx, cy);
      });
      return;
    }

    // Non-root: trunk positioned closer to the node for tighter tiers
    const trunkOffset = 12; // reduce horizontal distance between tiers
    const trunkX = Math.round(ulRect.left - panelRect.left + trunkOffset) + 0.5;

    // Compute Y coordinates for first and last connector centers
    const dotCenterY = (row) => {
      const dot = row.querySelector('.node-dot');
      const r = dot.getBoundingClientRect();
      return Math.round(r.top - panelRect.top + r.height / 2) + 0.5;
    };

    const firstY = dotCenterY(rows[0]);
    const lastY = dotCenterY(rows[rows.length - 1]);
    
    // Always draw trunk from the parent dot center to last child center.
    // Find the parent dot for this level (the dot immediately before this UL)
    const parentLi = ul.parentElement.closest('li');
    const parentDot = parentLi ? parentLi.querySelector(':scope > .node-row > .node-dot') : null;
    const parentDotRect = parentDot ? parentDot.getBoundingClientRect() : null;
    const parentCenterY = parentDotRect ? Math.round(parentDotRect.top - panelRect.top + parentDotRect.height / 2) + 0.5 : firstY;
    addLine(trunkX, parentCenterY, trunkX, lastY);

    rows.forEach((row) => {
      const dot = row.querySelector('.node-dot');
      if (!dot) return;
      const dotRect = dot.getBoundingClientRect();
      const cy = Math.round(dotRect.top - panelRect.top + dotRect.height / 2) + 0.5;
      const cx = Math.round(dotRect.left - panelRect.left + dotRect.width / 2) + 0.5;
      // Horizontal branch from trunk to dot center
      addLine(trunkX, cy, cx, cy);
    });
  };

  // Draw for each level
  const uls = tree.querySelectorAll('ul');
  uls.forEach((ul, index) => {
    const isRoot = ul.parentElement.classList.contains('tree');
    drawForLevel(ul, isRoot);
  });
}

window.addEventListener('resize', () => {
  requestAnimationFrame(drawSvgConnectors);
});
requestAnimationFrame(drawSvgConnectors);
