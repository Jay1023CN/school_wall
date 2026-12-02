(async function () {
  const wall = document.querySelector('[data-contributor-wall]');
  const list = wall.querySelector('[data-contributor-list]');
  const count = wall.querySelector('[data-contributor-count]');
  const preview = wall.dataset.contributorWall === 'preview';

  function renderEmpty() {
    const message = document.createElement('p');
    const link = document.createElement('a');
    message.className = 'contributor-wall-empty';
    message.append('还没有公开的共建记录。', link);
    link.href = '/feedback#feedbackForm';
    link.textContent = '提交一条建议';
    list.replaceChildren(message);
  }

  try {
    const response = await fetch('/api/feedback/contributors');
    const { code, data } = await response.json();
    if (!response.ok || code !== 200) throw new Error('贡献墙加载失败');
    if (count) count.textContent = data.total_accepted + ' 项已收录';
    if (!data.contributors.length) {
      renderEmpty();
      return;
    }

    const contributors = preview ? data.contributors.slice(0, 3) : data.contributors;
    const records = document.createDocumentFragment();
    contributors.forEach(author => {
      const entry = document.createElement('article');
      const titles = document.createElement('div');
      const signature = document.createElement('p');
      const visibleTitles = preview ? author.titles.slice(0, 2) : author.titles;

      entry.className = 'contributor-wall-entry';
      titles.className = 'contributor-wall-titles';
      signature.className = 'contributor-wall-signature';
      signature.textContent = (author.name || '热心同学') + ' 提出';

      visibleTitles.forEach(title => {
        const heading = document.createElement('h3');
        heading.className = 'contributor-wall-title';
        heading.textContent = title;
        titles.append(heading);
      });

      entry.append(titles, signature);
      records.append(entry);
    });
    list.replaceChildren(records);
  } catch (error) {
    const message = document.createElement('p');
    message.className = 'contributor-wall-error';
    message.textContent = '贡献墙暂时无法加载。';
    list.replaceChildren(message);
  }
})();
