"""The road and the way along it: where it runs, where the screens stand, where the camera is in each frame.

Lengths in metres, angles in radians. "left" is the distance to the left of the centre line, "s" the distance along it.
"""
from dataclasses import dataclass

import numpy as np

SIGNS = ["space-cargo-runner", "provenance-protocol", "chameleonshell", "bds-vault"]
SCREEN = (8.0, 5.0)  # 16:10, like the recordings
SCREEN_BOTTOM = 0.55
ROAD_HALF = 3.6
LANE = 1.8  # traffic keeps left in India
EYE = 1.4
FIRST_STOP = 95.0
LEG = 130.0
RIDE_OUT = 110.0  # way after the last stop, into the morning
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


SHOTS = {
    "wide": Shot(1600, 900, 27, 0.55, (0.32, 0.37), 0.44, 44, 62, 14, 38),
    "tall": Shot(720, 1480, 34, 0.90, (0.50, 0.20), 0.34, 22, 31, 7, 19),
}
STOP_DISTANCE = 16.0


def smooth(x):
    x = np.clip(x, 0.0, 1.0)
    return x * x * (3 - 2 * x)


class Route:
    def __init__(self):
        self.stops = [FIRST_STOP + LEG * i for i in range(len(SIGNS))]
        self.s = np.arange(-60.0, self.stops[-1] + END, STEP)
        bend = np.zeros_like(self.s)
        for stop in self.stops:
            bend[(self.s > stop + 3) & (self.s < stop + 31)] = -1 / 26  # tight, to the right, past the screen
            bend[(self.s > stop - 98) & (self.s < stop - 17)] = 1 / 75  # long, to the left, towards the next one
        kernel = np.hanning(int(12 / STEP))
        bend = np.convolve(bend, kernel / kernel.sum(), mode="same")
        self.angle = np.pi / 2 + np.concatenate([[0], np.cumsum(bend)[:-1] * STEP])
        middle = self.angle + bend * STEP / 2
        self.xy = np.stack([np.concatenate([[0], np.cumsum(f(middle))[:-1] * STEP]) for f in (np.cos, np.sin)], axis=1)
        self.signs = [self._sign(stop) for stop in self.stops]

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
        d = self.at(self.stops[i], LANE) - self.signs[i]
        return np.arctan2(d[1], d[0])

    def lay_by(self, s):
        """Extra width of the asphalt on the left. In front of each screen there is a place to pull over."""
        extra = np.zeros_like(np.asarray(s, float))
        for stop in self.stops:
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
        creep = 0.5  # the picture never freezes completely, also at a stop
        places, stops, start = [], [], 0.0
        for i, stop in enumerate(self.stops):
            n = shot.first if i == 0 else shot.leg
            places += list(self._ease(start, stop - creep / 2, n, from_rest=i > 0))
            stops.append([len(places), len(places) + shot.stop - 1])
            places += list(np.linspace(stop - creep / 2, stop + creep / 2, shot.stop, endpoint=False))
            start = stop + creep / 2
        places += list(self._ease(start, self.stops[-1] + RIDE_OUT, shot.last, to_rest=False))
        return np.array(places), stops

    @staticmethod
    def _ease(a, b, n, from_rest=True, to_rest=True):
        u = np.arange(n) / n
        if from_rest and to_rest:
            curve = smooth(u)
        elif to_rest:
            curve = 1 - (1 - u) ** 2
        else:
            curve = u * u
        return a + (b - a) * (0.03 * u + 0.97 * curve)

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

    def hides_screen(self, points, shot=SHOTS["wide"]):
        """True if a thing with these points (n, 3) ever stands between the rider and a screen."""
        points = np.asarray(points, float)
        for i, stop in enumerate(self.stops):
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