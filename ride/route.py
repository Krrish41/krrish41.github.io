"""The road and the way along it: where it runs, where the screens stand, where the camera is in each frame.

Lengths in metres, angles in radians. "left" is the distance to the left of the centre line, "s" the distance along it.
"""
from dataclasses import dataclass

import numpy as np

SIGNS = ["space-cargo-runner", "provenance-protocol", "chameleonshell", "section-ranking"]
SCREEN = (8.0, 5.0)  # 16:10, like the recordings
SCREEN_BOTTOM = 0.55
ROAD_HALF = 3.6
LANE = 1.8  # traffic keeps left in India
EYE = 1.4
FIRST_STOP = 95.0
LEG = 130.0
RIDE_OUT = 110.0  # way after the last stop, into the morning
LETTER = 250.0  # way from the last stop to the screen on which visitors write
END = 430.0  # road after the last stop, more than anybody sees
STEP = 0.25


@dataclass(frozen=True)
class Shot:
    """How one format of the ride is filmed. Places in the picture count from the top left, 0 to 1."""
    width: int
    height: int
    lens: float  # on the road, for a sensor 36 mm wide
    screen_share: float  # of the picture width, at a stop
    screen_at: tuple  # centre of the screen at a stop
    horizon: float  # on the road
    first: int  # frames before the first stop
    leg: int  # frames between two stops
    stop: int
    last: int  # frames after the last stop
    letter: int  # frames of the way down to the screen for letters
    boards: tuple  # the two direction boards there: distance, then place in the picture, width and height in metres for each


SHOTS = {
    "wide": Shot(1920, 1080, 27, 0.55, (0.32, 0.37), 0.44, 120, 170, 1, 100, 239,
                 (30.0, (0.795, 0.305, 6.0, 1.6), (0.795, 0.425, 6.0, 1.6))),
    "tall": Shot(720, 1480, 34, 0.90, (0.50, 0.20), 0.34, 80, 110, 1, 70, 159,
                 (6.0, (0.275, 0.43, 1.25, 0.5), (0.725, 0.43, 1.25, 0.5))),
}
STOP_DISTANCE = 16.0


def smooth(x):
    x = np.clip(x, 0.0, 1.0)
    return x * x * (3 - 2 * x)


class Route:
    def __init__(self):
        self.stops = [FIRST_STOP + LEG * i for i in range(len(SIGNS))]
        self.letter = self.stops[-1] + LETTER
        self.screens = [*self.stops, self.letter]
        self.s = np.arange(-60.0, self.stops[-1] + END, STEP)
        bend = np.zeros_like(self.s)
        for stop in self.screens:
            bend[(self.s > stop + 3) & (self.s < stop + 31)] = -1 / 26  # tight, to the right, past the screen
        for stop in self.stops:
            bend[(self.s > stop - 98) & (self.s < stop - 17)] = 1 / 75  # long, to the left, towards the next one
        kernel = np.hanning(int(12 / STEP))
        bend = np.convolve(bend, kernel / kernel.sum(), mode="same")
        self.angle = np.pi / 2 + np.concatenate([[0], np.cumsum(bend)[:-1] * STEP])
        middle = self.angle + bend * STEP / 2
        self.xy = np.stack([np.concatenate([[0], np.cumsum(f(middle))[:-1] * STEP]) for f in (np.cos, np.sin)], axis=1)
        self.signs = [self._sign(stop) for stop in self.screens]

    def heading(self, s):
        return np.interp(s, self.s, self.angle)

    def at(self, s, left):
        """Point beside the road."""
        s = np.asarray(s, float)
        a = self.heading(s)
        point = np.stack([np.interp(s, self.s, self.xy[:, i]) for i in (0, 1)], axis=-1)
        return point + np.stack([-np.sin(a), np.cos(a)], axis=-1) * np.asarray(left, float)[..., None]

    def _sign(self, stop):
        """Straight ahead of the stop and a little to the left, where the road has already turned away."""
        a = self.heading(stop)
        return self.at(stop, LANE + 3.6) + np.array([np.cos(a), np.sin(a)]) * STOP_DISTANCE

    def sign_angle(self, i):
        """Direction in which the screen shines: at the rider, who stands at the stop."""
        d = self.at(self.screens[i], LANE) - self.signs[i]
        return np.arctan2(d[1], d[0])

    def lay_by(self, s):
        """Extra width of the asphalt on the left. In front of each screen there is a place to pull over."""
        extra = np.zeros_like(np.asarray(s, float))
        for stop in self.screens:
            extra = np.maximum(extra, 6.5 * smooth((s - stop + 16) / 14) * smooth((stop + 26 - s) / 12))
        return extra

    def power(self, i, s):
        """How bright screen i shines, 0 to 1. The next one is switched on after the ride has left the one before."""
        on = 1.0 if i == 0 else float(smooth((s - self.stops[i - 1] - 9) / 12))
        return 0.0 if s > self.stops[i] + 45 else on

    def morning(self, s):
        """0 at night, 1 at the end of the ride. The first light shows a little before the last stop."""
        early = 0.16 * float(smooth((s - self.stops[-2] - 30) / 100))
        return early + (1 - early) * float(smooth((s - self.stops[-1] - 4) / (RIDE_OUT - 8)))

    def lamp(self, s):
        """Brightness of the bicycle light, 0 to 1. It runs on a hub dynamo, so it gets weaker when the ride stops."""
        dim = max(float(smooth((s - stop + 13) / 12) * smooth((stop + 9 - s) / 8)) for stop in self.stops)
        return 1 - 0.62 * dim

    def frames(self, shot):
        """Place on the road for each frame, and the first and last frame of each stop."""
        places, stops, start = [], [], 0.0
        for i, stop in enumerate(self.stops):
            n = shot.first if i == 0 else shot.leg
            places += list(self._ease(start, stop, n))
            stops.append([len(places), len(places) + shot.stop - 1])
            places += [stop] * shot.stop
            start = stop
        places += list(self._ease(start, self.stops[-1] + RIDE_OUT, shot.last))
        return np.array(places), stops

    @staticmethod
    def _ease(a, b, n):
        """Each way starts and ends slowly."""
        u = np.arange(n) / n
        return a + (b - a) * (0.03 * u + 0.97 * smooth(u))

    def camera(self, s, shot):
        """Position, heading, focal length and lens shift (in widths of the picture) at a place on the road."""
        eye = self.at(s, LANE)
        ahead = self.at(s + 13, LANE) - eye
        heading = np.arctan2(ahead[1], ahead[0])
        stop_lens = shot.screen_share * 36 * STOP_DISTANCE / SCREEN[0]
        lens, u, horizon = shot.lens, 0.5, shot.horizon
        ratio = shot.height / shot.width
        # A lit screen that is still far away stays in the picture, away from its edge.
        for i, stop in enumerate(self.stops):
            if s < stop and self.power(i, s) > 0:
                to_sign = self.signs[i] - eye
                aside = (np.arctan2(to_sign[1], to_sign[0]) - heading + np.pi) % (2 * np.pi) - np.pi
                limit = np.arctan(0.25 * 36 / lens)
                share = 1.0 if i == 0 else smooth((s - self.stops[i - 1] - 25) / 35)
                heading += share * max(0.0, aside - limit)
        for i, stop in enumerate(self.stops):
            weight = smooth((s - stop + 62) / 58) if s <= stop else 1 - smooth((s - stop - 0.5) / 11)
            if weight == 0 or s < stop - 62:
                continue
            to_sign = self.signs[i] - eye
            aim = np.arctan2(to_sign[1], to_sign[0]) - np.arctan((0.5 - shot.screen_at[0]) * 36 / stop_lens)
            heading += weight * ((aim - heading + np.pi) % (2 * np.pi) - np.pi)
            lens += weight * (stop_lens - lens)
            rise = (SCREEN_BOTTOM + SCREEN[1] / 2 - EYE) / STOP_DISTANCE * stop_lens / 36 / ratio
            horizon += weight * (shot.screen_at[1] + rise - horizon)
        return eye, heading, lens, (horizon - 0.5) * ratio

    def letter_camera(self, u, shot):
        """From high above the road, looking straight down, to the screen for letters. u runs from 0 to 1.

        Position with height, heading, angle downwards, focal length and lens shift.
        """
        sign, lens = self.signs[-1], shot.screen_share * 36 * STOP_DISTANCE / SCREEN[0]
        to_sign = sign - self.at(self.letter, LANE)
        heading = np.arctan2(to_sign[1], to_sign[0]) - np.arctan((0.5 - shot.screen_at[0]) * 36 / lens)
        rise = (SCREEN_BOTTOM + SCREEN[1] / 2 - EYE) / STOP_DISTANCE * lens / 36
        sink, tilt = float(smooth(u / 0.96)), float(smooth((u - 0.06) / 0.94))
        eye = self.at(self.letter - 30 * (1 - sink), LANE)
        wide_lens = shot.lens + (lens - shot.lens) * tilt
        shift = tilt * ((shot.screen_at[1] - 0.5) * shot.height / shot.width + rise)
        return (*eye, EYE + 62 * (1 - sink) ** 1.5), heading, np.pi / 2 * (1 - tilt), wide_lens, shift

    def boards(self, shot):
        """Centre (x, y, z), width, height and direction of the two boards beside the screen for letters."""
        (x, y, eye), heading, _, lens, shift = self.letter_camera(1.0, shot)
        distance, *places = shot.boards
        found = []
        for across, down, width, tall in places:
            left = (0.5 - across) * 36 / lens * distance
            z = eye + ((0.5 - down) * shot.height / shot.width + shift) * 36 / lens * distance
            ahead, side = np.array([np.cos(heading), np.sin(heading)]), np.array([-np.sin(heading), np.cos(heading)])
            xy = np.array([x, y]) + distance * ahead + left * side
            found.append(((*xy, z), width, tall, heading + np.pi))
        return found

    def hides_screen(self, points, shot=SHOTS["wide"]):
        """True if a thing with these points (n, 3) ever stands between the rider and a screen."""
        points = np.asarray(points, float)
        for i, stop in enumerate(self.screens):
            a = self.sign_angle(i)
            facing, side = np.array([np.cos(a), np.sin(a)]), np.array([-np.sin(a), np.cos(a)])
            eyes = self.at(np.arange(stop - 125, stop + 14, 1.0), LANE)
            depth_eye = (eyes - self.signs[i]) @ facing
            depth = (points[:, :2] - self.signs[i]) @ facing
            for eye, d in zip(eyes[depth_eye > 0.5], depth_eye[depth_eye > 0.5]):
                between = (depth > -0.1) & (depth < d - 0.3)
                if not between.any():
                    continue
                p, k = points[between], d / (d - depth[between])
                x = ((eye - self.signs[i]) + (p[:, :2] - eye) * k[:, None]) @ side
                z = EYE + (p[:, 2] - EYE) * k
                if ((np.abs(x) < SCREEN[0] / 2 + 0.4) & (z > SCREEN_BOTTOM - 0.15) & (z < SCREEN_BOTTOM + SCREEN[1] + 0.3)).any():
                    return True
        return False