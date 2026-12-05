const weatherNames = {
  clear: 'ясно', overcast: 'пасмурно', rain: 'дождь', drizzle: 'морось',
  storm: 'гроза', fog: 'туман', snow: 'снег', blizzard: 'метель'
};

const order = Object.keys(weatherNames);

module.exports = {
  weatherNames,
  nextWeather: current => order[(order.indexOf(current) + 1) % order.length]
};
