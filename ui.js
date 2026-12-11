const select = s => document.querySelector(s);
function render() {
  const list = select('dl'), warnings = select('#warnings');
  list.replaceChildren(); warnings.replaceChildren();
  select('#address').textContent = '';
  try {
    const result = readLink(select('#url').value);
    select('#address').textContent = result.address;
    select('#message').textContent = result.rows.length ? '' : 'В адресе нет параметров запроса.';
    for (const text of result.warnings) {
      const item = document.createElement('li'); item.textContent = text; warnings.append(item);
    }
    for (const {key,value,label} of result.rows) {
      const row = document.createElement('div'), title = document.createElement('dt'), detail = document.createElement('dd'), code = document.createElement('code');
      title.textContent = label;
      code.textContent = key;
      title.append(code); detail.textContent = value === '' ? 'Пусто' : value.replace(/^ +/, spaces=>'␣'.repeat(spaces.length));
      row.append(title,detail); list.append(row);
    }
  } catch (error) { select('#message').textContent = error.message; }
}
select('form').onsubmit = event => {event.preventDefault();render();};
select('#url').oninput = render;
for (const example of examples) {
  const button = document.createElement('button'); button.textContent = example.label;
  button.onclick = () => { select('#url').value = example.url; render(); };
  select('.samples').append(button);
}
select('#url').value = examples[0].url;
render();
