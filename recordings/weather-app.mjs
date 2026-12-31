// Real weather of the moment of the recording. The recipe looks up where it rains right now
// and where the evening is clear, so the cities differ with each recording.
const CITIES = [
  ['London, UK', 51.51, -0.13], ['Dublin, Ireland', 53.33, -6.25], ['Bergen, Norway', 60.39, 5.32], ['Reykjavik', 64.14, -21.9],
  ['Hamburg', 53.55, 9.99], ['Lisbon', 38.72, -9.13], ['Milan', 45.46, 9.19], ['Istanbul', 41.01, 28.95], ['Athens, Greece', 37.98, 23.73],
  ['Singapore', 1.29, 103.85], ['Jakarta', -6.21, 106.85], ['Kuala Lumpur', 3.14, 101.69], ['Manila', 14.6, 120.98], ['Bandung', -6.92, 107.61],
  ['Medan', 3.58, 98.67], ['Davao', 7.07, 125.61], ['Darwin, Australia', -12.46, 130.84], ['Sydney', -33.87, 151.21], ['Brisbane', -27.47, 153.03],
  ['Auckland', -36.85, 174.76], ['Suva', -18.14, 178.44], ['Honolulu', 21.31, -157.86], ['Tokyo', 35.69, 139.69], ['Taipei', 25.05, 121.53],
  ['Hanoi', 21.02, 105.84], ['Seoul', 37.57, 126.98], ['Mumbai', 19.07, 72.88], ['Kolkata', 22.56, 88.36], ['Dubai', 25.07, 55.17],
  ['Nairobi', -1.29, 36.82], ['Cape Town', -33.92, 18.42], ['Lusaka', -15.41, 28.29], ['Antananarivo', -18.91, 47.54], ['Cairo, Egypt', 30.06, 31.25],
  ['Bogota', 4.61, -74.08], ['Quito', -0.23, -78.52], ['Manaus', -3.1, -60.03], ['Sao Paulo', -23.55, -46.64], ['Rio de Janeiro', -22.91, -43.18],
  ['Lima', -12.04, -77.03], ['Santiago, Chile', -33.46, -70.65], ['Seattle', 47.61, -122.33], ['Vancouver', 49.25, -123.12], ['Miami', 25.77, -80.19],
  ['Mexico City', 19.43, -99.13], ['Phoenix, US', 33.45, -112.07], ['Perth, Australia', -31.95, 115.86],
];
const chosen = {};

async function chooseCities() {
  const list = i => CITIES.map(city => city[i]).join();
  const answer = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${list(1)}&longitude=${list(2)}`
    + '&current=weather_code,is_day,cloud_cover,precipitation&hourly=cloud_cover&forecast_hours=14&daily=sunset&forecast_days=1&timezone=auto&timeformat=unixtime');
  const places = (await answer.json()).map((place, i) => ({
    name: CITIES[i][0],
    ...place.current,
    toSunset: (place.daily.sunset[0] - place.current.time) / 3600,
    clouds: place.hourly.cloud_cover.reduce((a, b) => a + b, 0) / place.hourly.cloud_cover.length,
  }));
  const rain = places
    .filter(place => [53, 55, 61, 63, 65, 80, 81, 82].includes(place.weather_code))
    .sort((a, b) => b.is_day - a.is_day || b.weather_code - a.weather_code || b.precipitation - a.precipitation)[0];
  const evening = places
    .filter(place => place.weather_code <= 2 && place.toSunset > 1.5 && place.toSunset < 7)
    .sort((a, b) => Math.abs(a.clouds - 25) - Math.abs(b.clouds - 25))[0];
  if (!rain || !evening) throw new Error('no city with rain or no clear evening right now, record later');
  Object.assign(chosen, { rain, evening });
  console.log(`rain in ${rain.name} (${rain.weather_code}), clear evening in ${evening.name}, sunset in ${evening.toSunset.toFixed(1)} h`);
}

export default {
  url: 'https://krrish41.github.io/weather-app/',
  viewport: { width: 1040, height: 650 },
  poster: 3,
  async prepare({ page }) {
    await chooseCities();
    await page.goto(`https://krrish41.github.io/weather-app/?city=${encodeURIComponent(chosen.rain.name)}`);
    await page.locator('.details:visible').waitFor();
    await page.waitForTimeout(9000); // until the glass is full of drops
  },
  steps: [
    {
      cue: 'Real rain at the time of the recording. Wipe the glass to see through',
      async run({ moveTo, wait }) {
        await wait(900);
        await moveTo(250, 170, 450);
        await moveTo(420, 330, 550);
        await moveTo(560, 160, 550);
        await moveTo(730, 320, 550);
        await wait(900);
      },
    },
    {
      cue: 'Search any city in the world',
      async run({ page, click, wait }) {
        await click('#city', 700);
        await page.keyboard.type(chosen.evening.name, { delay: 75 });
        await page.keyboard.press('Enter');
        await wait(3000);
      },
    },
    {
      cue: 'Play the next hours, the sun moves as it does there',
      async run({ page, click }) {
        await click('.play', 800);
        const until = Math.ceil(chosen.evening.toSunset) + 3;
        await page.waitForFunction(hour => Number(document.querySelector('#hours').value) >= hour, until);
        await click('.play', 10);
        await page.waitForTimeout(2300);
      },
    },
  ],
};