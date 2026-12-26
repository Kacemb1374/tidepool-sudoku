"""Pack the trained network (net.npz) into src/digit-net.json: 8-bit weights, one scale per layer."""
import base64, json, sys
import numpy as np
net = np.load(sys.argv[1]); out = {}
for k in net.files:
    a = net[k].astype('f4').ravel(); s = float(np.abs(a).max()) / 127
    out[k] = {'s': float(f'{s:.6g}'), 'd': base64.b64encode(np.round(a / s).astype('i1').tobytes()).decode()}
json.dump(out, open(sys.argv[2], 'w'), separators=(',', ':'))
