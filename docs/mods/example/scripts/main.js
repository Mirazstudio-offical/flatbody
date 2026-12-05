const { weatherNames, nextWeather } = require('scripts/weather.js');

let marker = true;
let sinceRedraw = 0;

function showPanel(state) {
  const speed = state.vehicle ? Math.round(Math.abs(state.vehicle.speed)) : 0;
  game.ui.panel('main', {
    title: 'Пульт водителя',
    lines: [
      state.vehicle ? 'Скорость: ' + speed + ' px/с' : 'Пешком',
      'Погода: ' + weatherNames[state.weather]
    ],
    buttons: [
      { id: 'noon', label: 'Полдень' },
      { id: 'weather', label: 'Погода' },
      { id: 'car', label: 'Машина' },
      { id: 'apple', label: 'Яблоко' },
      { id: 'marker', label: 'Метка' }
    ]
  });
}

function drawMarker(state) {
  if (!marker) return game.draw('marker', null);
  return game.draw('marker', [
    { type: 'circle', x: state.player.x, y: state.player.y, r: 40, stroke: true, width: 2, color: '#e0ab45', alpha: 0.8 }
  ]);
}

game.on('start', async state => {
  await game.notify('мод запущен');
  showPanel(state);
});

game.on('tick', (dt, state) => {
  drawMarker(state);
  sinceRedraw += dt;
  if (sinceRedraw < 0.25) return;
  sinceRedraw = 0;
  showPanel(state);
});

game.on('button', async id => {
  const state = game.state;
  if (id === 'noon') await game.setTime(12);
  if (id === 'weather') await game.setWeather(nextWeather(state.weather));
  if (id === 'car') await game.spawnVehicle('sedan', { color: '#c9922b' });
  if (id === 'apple') await game.giveItem('golden_apple', 1);
  if (id === 'marker') marker = !marker;
});
