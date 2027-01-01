# Paints the room that the fighters' steel reflects: a dim hall with a few soft lamps, as one flat picture of the whole
# room all round (left to right is once around, top to bottom is ceiling to floor). Unity folds it into a cube.
#   python3 studio.py <out.png>
import sys
import numpy as np
from PIL import Image

W, H = 1024, 512
lon = (np.arange(W) + 0.5) / W * 2 * np.pi - np.pi          # -pi..pi, 0 is straight ahead of the fighter
lat = np.pi / 2 - (np.arange(H) + 0.5) / H * np.pi          # +pi/2 (up) .. -pi/2 (down)
lon, lat = np.meshgrid(lon, lat)
d = np.stack([np.cos(lat) * np.sin(lon), np.sin(lat), np.cos(lat) * np.cos(lon)], -1)

def lamp(direction, colour, spread, power):
    v = np.array(direction, float); v /= np.linalg.norm(v)
    return power * np.exp((d @ v - 1) / spread)[..., None] * np.array(colour, float)

up = d[..., 1:2]
room = np.where(up > 0, np.array([0.16, 0.14, 0.13]) + up * np.array([0.10, 0.09, 0.08]), np.array([0.05, 0.04, 0.035]) * (1 + up))
room = room + lamp((1.5, 3.0, 2.0), (1.00, 0.92, 0.80), 0.060, 2.6)     # key lamp, front and to the right, warm
room = room + lamp((-2.2, 1.4, 1.0), (0.78, 0.84, 1.00), 0.090, 0.9)    # cool fill from the left
room = room + lamp((-2.0, 1.5, -2.0), (0.90, 0.30, 0.18), 0.050, 1.5)   # ember rim from behind
room = room + lamp((0.0, 1.0, 0.0), (1.00, 0.96, 0.90), 0.150, 0.5)     # a glow from the rafters
horizon = np.exp(-(lat / 0.10) ** 2)[..., None] * np.array([0.10, 0.08, 0.07])
picture = np.clip(room + horizon, 0, 1) ** (1 / 2.2)
Image.fromarray((picture * 255 + 0.5).astype(np.uint8)).save(sys.argv[1], optimize=True)
