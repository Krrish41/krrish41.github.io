// The page scrolls as always. Only the camera follows it in a way of its own: near a project it rides up to the screen
// and stays there, and a little more scrolling lets it go to the open road again.
// Places are given in windows from the top of the page, goals and cameras as numbers of pictures.
export const block = 2; // a way and its stop
export const catchAt = 0.45; // from here on the next stop has the camera
const letGo = 0.06;
const openRoad = [0.24, 0.52]; // the share of the way that the visitor moves along by himself
export const lastWay = 0.8; // into the morning

export const lengthOf = stops => stops.length * block + lastWay;

export function goalOf(position, stops, count) {
  const n = Math.min(Math.max(0, Math.floor(position / block)), stops.length);
  const rest = position - n * block;
  const from = n ? stops[n - 1] : 0;
  const to = stops[n] ?? count - 1;
  if (n < stops.length && rest >= catchAt) return to;
  if (n && rest < letGo) return from;
  const [first, last] = [n ? openRoad[0] : 0, n < stops.length ? openRoad[1] : 1];
  const end = n < stops.length ? catchAt : lastWay;
  const start = n ? letGo : 0;
  // A whole number, because the camera must not rest between two pictures: things near it would be seen twice.
  return Math.round(from + (to - from) * (first + (last - first) * Math.min(1, Math.max(0, (rest - start) / (end - start)))));
}

// On the quick ride to a link no stop holds the camera: the road passes evenly.
export function passing(position, stops, count) {
  const marks = [[0, 0], ...stops.map((stop, n) => [n * block + catchAt + 0.37, stop]), [lengthOf(stops), count - 1]];
  const next = Math.max(1, marks.findIndex(([place]) => place >= position));
  const [[a, from], [b, to]] = [marks[next - 1], marks[next]];
  return position >= b ? count - 1 : from + (to - from) * Math.max(0, (position - a) / (b - a));
}

// The camera has weight: it starts softly, rides with a steady pace and comes to rest softly.
export function startCamera(pace, rush = 1.6) {
  const camera = { at: 0, speed: 0 };
  camera.jump = goal => { camera.at = goal; camera.speed = 0; };
  // Answers whether it still moves. Seconds is the time since the last step.
  // In a hurry it follows closely.
  camera.step = (goal, seconds, hurry) => {
    const way = goal - camera.at;
    if (seconds > 0.5 || (Math.abs(way) < 0.02 && Math.abs(camera.speed) < 1)) { // the window was covered, or it is there
      camera.jump(goal);
      return false;
    }
    const most = hurry ? Infinity : Math.max(pace, Math.abs(way) * rush); // whoever scrolls far is not kept waiting
    const [pull, grip] = hurry ? [15, 60] : [4.6, 18.4]; // grip is four times pull: the quickest way to come to rest without swinging past
    for (let left = seconds; left > 0; left -= 0.008) { // small steps, so that it is the same on every screen
      const step = Math.min(left, 0.008);
      const wish = Math.min(most, Math.max(-most, (goal - camera.at) * pull));
      camera.speed += (wish - camera.speed) * (1 - Math.exp(-step * grip));
      camera.at += camera.speed * step;
    }
    return true;
  };
  return camera;
}
