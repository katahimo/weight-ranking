"""アイテム画像(public/img/items)に残った白い背景を透明にする。

    python scripts/cutout.py <元画像のフォルダ> <書き出し先のフォルダ> [id ...]

Pillow・NumPy・SciPy が必要。書き出した画像をもう一度かけると輪郭が細るので、必ず元画像(コミット e05eeaefc4 の public/img/items)から作る。
白い紙の上での見た目はほぼ変わらず、色の付いた背景で白い縁や白い塊が出なくなる。
"""
import sys
from multiprocessing import Pool
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage as nd

# 直すところがない
KEEP = set('a4_paper atmosphere diamond_1ct everest fuji kurobe_dam postcard bowling_ball diatom_plankton cumulonimbus school_pool balloon dandelion_seed'.split())
# 円い画像。濃紺の「宇宙」の画面で明るい縁が出ないよう、少し内側の円で切り直す
DISC = set('''andromeda blackhole_sgr earth galaxy halley_comet iss jupiter mars mercury moon neptune neutron_star oceans pluto
solar_system sun universe uranus venus white_hole'''.split())
# 本体が背景と同じくらい明るい。輪郭を 1 画素けずるだけにする
LIGHT = set('''airplane alpaca ambulance baseball beluga_whale bread_slice bus cabbage_butterfly car cargo_plane chicken cloud cotton_ball
cruise_ship eraser goat jellyfish lake_biwa milk notebook origami petbottle pingpong polar_bear rabbit raindrop
rice_bag5 rice_grain school_building school_milk sheep shinkansen_car shinkansen_full shortcake snowman soap_bubble soccerball straw
tissue tokyo_dome_water vending_machine washing_machine water_molecule yen1 yen5 yen10 yen50 yen100 yen500 red_blood_cell sand_grain
smartphone tablet tv fridge scissors snowflake sakura_tree onigiri dragonfly red_dragonfly paper_clip bill1000 snowman hydrogen_atom'''.split())
# LIGHT のうち、囲まれた白が背景であるもの
HOLES = set('chicken goat yen5 yen50 scissors snowflake paper_clip polar_bear alpaca sheep sakura_tree'.split())
# 光の玉。ふちへ向かって透明にする
GLOW = set('electron neutrino'.split())
# 白い部分が輪郭や内側にある。背景とみなすのは、ほぼ真っ白な画素だけ
STRICT = set('''adult anglerfish axolotl barn_swallow basking_shark bicycle black_bear bowhead_whale butterfly child clownfish coelacanth cow curry_rice
daikon daphnia dodo dugong eagle fairyfly feather firetruck fruit_fly garbage_truck giant_anteater giant_clam goldfish
great_white guinea_pig h3_rocket hankyu_train helicopter humpback_whale killer_whale koala manta_ray megalodon mixer_truck
motorcycle narwhal oil_tanker orca ostrich owl panda penguin pig police_car potato_chip ramen randoseru_empty randoseru_full rocket
salmon saturn seal shirase skytree squid statue_of_liberty swordtip_squid tadpole tokyo_tower dog walrus whale_shark wolf yamanote_car
zebra hamburger hot_air_balloon burj_khalifa school_desk coronavirus honeybee morning_glory russia japan'''.split())
# 地面の影がある。影は半透明の黒にする
SHADOW = set('''acorn anaconda armadillo bat boulder bulldozer bumblebee_bat cat chimpanzee cicada cockroach crocodile dog dumbbell
etruscan_shrew fox frog guinea_pig hedgehog honeybee japanese_freshwater_crab japanese_spiny_lobster polar_bear kabutomushi lizard macaque mantis newborn_baby otter pillbug
red_panda sea_lion sea_slug sparrow spider_crab squirrel stag_beetle star_nosed_mole strawberry tanuki temple_bell
tortoise turtle velociraptor watermelon egg peacock crayfish hamster mole platypus venus_flytrap capybara octopus tree_frog meerkat
walrus seal barn_swallow'''.split())
# start: 影を探し始める高さ(上から何割)
# deep: この高さより下では、暗い影も影とみなす
# loose: 影がかかって少し暗い、囲まれた白も背景とみなす | least: 背景とみなす囲まれた白の、最小の画素数
OPTIONS = {
    'acorn': dict(start=0.63, shade=52, grey=26, rough=40),
    'strawberry': dict(start=0.68, shade=60, grey=50, rough=40),
    'watermelon': dict(start=0.8, shade=40, grey=17, rough=40),
    'pillbug': dict(start=0.8, grey=14, rough=60, deep=0.9),
    'macaque': dict(start=0.9),
    'salmon': dict(white=236),
    'dog': dict(start=0.88, loose=True),
    'sparrow': dict(start=0.76, grey=40),
    'hedgehog': dict(start=0.82, grey=20),
    'polar_bear': dict(start=0.9),
    'honeybee': dict(start=0.5, loose=True, grey=45),
    'japanese_freshwater_crab': dict(start=0.4, grey=45),
    'japanese_spiny_lobster': dict(start=0.4, grey=45),
    'bicycle': dict(loose=True, least=6),
    'ferris_wheel': dict(least=6),
    'akashi_bridge': dict(least=6),
    'snowflake': dict(loose=True),
    'morning_glory': dict(loose=True),
    'koala': dict(loose=True),
    'cow': dict(white=253),
    'dumbbell': dict(start=0.45),
    'cicada': dict(start=0.35, shade=120, grey=14, rough=9),
    'lizard': dict(start=0.35),
    'cockroach': dict(start=0.3),
    'kabutomushi': dict(start=0.4),
    'stag_beetle': dict(start=0.4),
    'bat': dict(start=0.5),
    'spider_crab': dict(start=0.4),
    'tortoise': dict(start=0.75),
    'sea_lion': dict(start=0.8),
    'seal': dict(start=0.85),
    'temple_bell': dict(start=0.85),
    'guinea_pig': dict(start=0.85),
}

EIGHT = np.ones((3, 3))


def components(mask):
    parts, n = nd.label(mask, EIGHT)
    return parts, n


def connected(mask, seed):
    parts, _ = components(mask | seed)
    return np.isin(parts, np.unique(parts[seed])) & mask


def holes(low, chroma, solid, least, loose):
    """囲まれた背景: 広く、むらのない白。loose: 影がかかって少し暗いものも含める"""
    parts, n = components((low >= (232 if loose else 246)) & (chroma <= (14 if loose else 8)) & solid)
    out = np.zeros_like(solid)
    if not n:
        return out
    index = np.arange(1, n + 1)
    size, mean, std = nd.sum(solid, parts, index), nd.mean(low, parts, index), nd.standard_deviation(low, parts, index)
    return np.isin(parts, index[(size >= least) & (mean > (240 if loose else 251)) & (std < (8 if loose else 2.7))])


def cut(rgb, alpha, name):
    how = OPTIONS.get(name, {})
    light = name in LIGHT
    rgb = rgb * (alpha / 255)[..., None] + 255 * (1 - alpha / 255)[..., None]  # 白い紙に置いた色
    low, chroma = rgb.min(axis=2), rgb.max(axis=2) - rgb.min(axis=2)
    outside = alpha < 128
    if name in GLOW:
        yy, xx = np.indices(low.shape)
        ys, xs = np.where(~outside)
        r = np.hypot((xx - xs.mean()) / np.ptp(xs), (yy - ys.mean()) / np.ptp(ys)) * 2
        t = np.clip((0.97 - r) / 0.5, 0, 1)
        return t * t * (3 - 2 * t), rgb
    if name in DISC:
        yy, xx = np.indices(low.shape)
        ys, xs = np.where(~outside)
        r = np.hypot(xx - (xs.min() + xs.max()) / 2, yy - (ys.min() + ys.max()) / 2)
        return np.clip(min(np.ptp(xs), np.ptp(ys)) / 2 - 1.5 - r, 0, 1), rgb
    rows = np.where(~outside.all(axis=1))[0]
    lower = np.arange(low.shape[0])[:, None] > rows[0] + how.get('start', 0.6) * np.ptp(rows)
    removed = outside.copy()
    if not light or name in HOLES:
        removed |= holes(low, chroma, ~outside, how.get('least', 24), how.get('loose', not light and name not in STRICT))
    if light and name in SHADOW:
        removed |= connected((low >= 243) & lower, removed)
    if not light:
        removed |= connected((low >= how.get('white', 247 if name in STRICT else 226)) & (chroma <= how.get('chroma', 22)), removed)
    shade = np.zeros_like(removed)
    if name in SHADOW:
        smooth = nd.generic_gradient_magnitude(nd.gaussian_filter(low, 0.7), nd.sobel) / 8 < how.get('rough', 14)
        deepest = np.arange(low.shape[0])[:, None] > rows[0] + how.get('deep', 2) * np.ptp(rows)
        shade = connected((low >= np.where(deepest, 45, how.get('shade', 105))) & (chroma <= how.get('grey', 26)) & smooth & lower & ~removed, nd.binary_dilation(removed, EIGHT))
        shade = nd.binary_opening(shade, EIGHT) & ~removed
    solid = ~removed & ~shade
    parts, n = components(solid)
    if n > 1:  # かけら
        size = nd.sum(solid, parts, np.arange(n + 1))
        crumbs = solid & (size < 12)[parts]
        solid &= ~crumbs
        removed |= crumbs
    # 影: 白い紙の上で同じ色に見える、半透明の暗い色
    faint = removed & ~outside & (name in SHADOW)  # 影の薄いところ。段が付かないように残す
    shadow = np.where(shade | faint, 1 - low / 255, 0) * (alpha / 255)
    if light:
        soft = nd.gaussian_filter(solid.astype(float), 0.9)
        opacity = np.maximum(np.clip((soft - 0.55) / 0.35, 0, 1), solid & (low < 200))  # 細い線は残す
        colour = rgb
    else:
        # 輪郭の画素は、白と、内側の色との混合とみなす
        core = nd.binary_erosion(solid, EIGHT, iterations=3) | (solid & (low < how.get('dark', 110)))
        if core.sum() < 20:
            core = solid
        _, (iy, ix) = nd.distance_transform_edt(~core, return_indices=True)
        inner = rgb[iy, ix]
        way = inner - 255
        a = np.clip(((rgb - 255) * way).sum(axis=2) / np.maximum((way**2).sum(axis=2), 1), 0, 1)
        geometry = np.clip((nd.gaussian_filter(solid.astype(float), 0.7) - 0.3) / 0.4, 0, 1)
        opacity = np.where(core, 1, np.where(solid, np.minimum(1, np.maximum(a, 0) * 1.0), 0)) * np.where(solid, np.maximum(geometry, 0.35), 0)
        opacity = np.where(core, np.maximum(opacity, 0.85), opacity)
        # a で薄くした分の白を色から取り除く
        clean = np.clip(255 + (rgb - 255) / np.maximum(a, 0.25)[..., None], 0, 255)
        colour = np.where((solid & ~core)[..., None], clean, rgb)
    total = np.maximum(opacity, shadow) if light else opacity + shadow * (1 - opacity)
    dark = np.clip(255 + (rgb - 255) / np.maximum(shadow, 0.02)[..., None], 0, 255)
    share = (opacity / np.maximum(total, 1e-3))[..., None]
    colour = colour * share + dark * (1 - share)
    return total, colour


def run(job):
    source, target = job
    image = Image.open(source).convert('RGBA')
    name = source.stem
    if name in KEEP:
        (target / source.name).write_bytes(source.read_bytes())
        return
    data = np.asarray(image).astype(float)
    opacity, colour = cut(data[..., :3], data[..., 3], name)
    opacity = np.where(opacity < 0.02, 0, opacity)
    # 縮小表示で透明な画素の色がにじまないよう、近くの色を入れておく
    _, (iy, ix) = nd.distance_transform_edt(opacity == 0, return_indices=True)
    colour = np.clip(colour, 0, 255)[iy, ix]
    out = np.round(np.dstack([colour, opacity * 255])).astype('uint8')
    Image.fromarray(out, 'RGBA').save(target / source.name, quality=88)


if __name__ == '__main__':
    source, target = Path(sys.argv[1]), Path(sys.argv[2])
    if source.resolve() == target.resolve():
        sys.exit('元画像と書き出し先は別のフォルダにする')
    names = sys.argv[3:] or sorted(p.stem for p in source.glob('*.webp'))
    with Pool() as pool:
        pool.map(run, [(source / f'{n}.webp', target) for n in names], chunksize=4)
