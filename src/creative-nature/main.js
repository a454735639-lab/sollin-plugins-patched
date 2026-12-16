/// <reference path="../sdk-types/index.d.ts" />

const films = [
  { id: 'butterfly', title: '蝶翼', note: '花间停驻，细看翅膀的纹路' },
  { id: 'bee', title: '访花', note: '跟着蜜蜂穿过花丛' },
];
const landscape = id => 'https://images.unsplash.com/photo-' + id + '?w=800';

function feature() {
  return {
    id: 'nature.feature', type: 'layout',
    root: {
      type: 'column', background: '#173732', padding: 14, gap: 12, radius: 22,
      children: [
        { type: 'image', text: '林间放映室', url: landscape('1473448912268-2022ce9509d8'),
          aspectRatio: 2.4, radius: 14, actionId: 'browse' },
        { type: 'row', gap: 10, children: [
          { type: 'column', gap: 4, children: [
            { type: 'text', text: '微观放映室', color: '#FFFFFF', bold: true, fontSize: 21 },
            { type: 'text', text: '花园里的两位访客', color: '#B6D5C8', fontSize: 13 },
          ] },
          { type: 'button', text: '选片', actionId: 'browse', width: 80,
            background: '#D9F5AE', color: '#173732', radius: 22 },
        ] },
      ],
    },
  };
}

function selection(selected) {
  const current = films.find(film => film.id === selected);
  const blocks = current ? [{
    id: 'screen', type: 'video', text: current.title, aspectRatio: 16 / 9, radius: 16,
    url: 'https://flutter.github.io/assets-for-api-docs/assets/videos/' + current.id + '.mp4',
  }] : [{
    id: 'gallery', type: 'layout',
    root: { type: 'grid', columns: 2, gap: 10, children: films.map((film, index) => ({
      type: 'column', gap: 6, actionId: 'selectFilm', payload: { id: film.id },
      children: [
        { type: 'image', text: film.title, aspectRatio: 1.5, radius: 12,
          url: landscape(index ? '1470770841072-f978cf4d019e' : '1473448912268-2022ce9509d8') },
        { type: 'text', text: film.title, bold: true },
      ],
    })) },
  }];
  blocks.push({
    id: 'playlist', type: 'media_list', title: '短片列表',
    items: films.map(film => ({
      id: film.id, title: film.title, subtitle: film.note,
      actionId: 'selectFilm', payload: { id: film.id },
      presentation: { badges: film === current ? [{ text: '已选' }] : [] },
    })),
  }, {
    id: 'actions', type: 'action_group',
    actions: [{ id: 'browse', label: '选片画廊' }, { id: 'done', label: '关闭' }],
  });
  return {
    id: 'nature.' + (selected || 'gallery'), title: current ? current.title : '花园短片集',
    subtitle: current ? '点击播放 · 可拖动进度条' : '点图片或列表选择短片',
    heightFraction: current ? 0.8 : 0.68, maxWidth: 580, padding: 18, gap: 14, blocks,
  };
}

globalThis.sollinPlugin = {
  async getHomeSections() { return [feature()]; },
  async getLibraryPage() { return { id: 'nature', title: '微观放映室', blocks: [feature()] }; },
  async invokeAction({ actionId, payload }) {
    if (actionId === 'done') return { closeSheet: true };
    if (actionId === 'browse') return { sheet: selection() };
    if (actionId === 'selectFilm') return { sheet: selection(payload.id) };
    return { toast: '请选择短片' };
  },
};
