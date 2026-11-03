// Builds the PROFIN VRAY engine: three-gpu-pathtracer 0.0.23 (the version the Classic engine loads) with the
// fixes found by comparing renders against V-Ray 7 on material test cards. Run once after changing a patch:
//
//   node profin-studio/vendor/profin-vray/build.mjs [--from path/to/index.module.js]
//
// Without --from the original bundle is downloaded from jsDelivr (the same URL as the importmap). Every patch
// names the exact text it replaces and the build stops if one no longer matches, so a library upgrade can't
// silently drop a fix. Output: pathtracer.module.js (+ the library's MIT LICENSE) next to this file.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const VERSION = '0.0.23';
const CDN = `https://cdn.jsdelivr.net/npm/three-gpu-pathtracer@${VERSION}`;
const here = path.dirname(fileURLToPath(import.meta.url));

// Exact environment importance sampling over the 32-bit CDF tables built in updateFrom (patch 5): sampling
// and pdf read the same table, so direct sky light and BSDF-sampled sky hits are weighted consistently.
const ENV_SAMPLING_GLSL = `	float envMarginalCdf( int y ) {

		return y < 0 ? 0.0 : texelFetch( envMapInfo.marginalWeights, ivec2( y, 0 ), 0 ).r;

	}

	float envConditionalCdf( int x, int y ) {

		return x < 0 ? 0.0 : texelFetch( envMapInfo.conditionalWeights, ivec2( x, y ), 0 ).r;

	}

	// probability of picking the texel under uv, converted to solid angle
	float envTexelPdf( vec2 uv, vec3 direction ) {

		ivec2 size = textureSize( envMapInfo.conditionalWeights, 0 );
		int x = clamp( int( uv.x * float( size.x ) ), 0, size.x - 1 );
		int y = clamp( int( uv.y * float( size.y ) ), 0, size.y - 1 );
		float p = ( envMarginalCdf( y ) - envMarginalCdf( y - 1 ) ) * ( envConditionalCdf( x, y ) - envConditionalCdf( x - 1, y ) );
		return p * float( size.x * size.y ) * equirectDirectionPdf( direction );

	}

	// samples the color given env map with CDF and returns the pdf of the direction
	float sampleEquirect( vec3 direction, inout vec3 color ) {

		if ( envMapInfo.totalSum == 0.0 ) {

			color = vec3( 0.0 );
			return 1.0;

		}

		vec2 uv = equirectDirectionToUv( direction );
		color = texture2D( envMapInfo.map, uv ).rgb;
		return envTexelPdf( uv, direction );

	}

	// samples a direction of the envmap with color and retrieves pdf
	float sampleEquirectProbability( vec2 r, inout vec3 color, inout vec3 direction ) {

		ivec2 size = textureSize( envMapInfo.conditionalWeights, 0 );

		// row: first marginal CDF entry above r.x
		int lo = 0, hi = size.y - 1;
		for ( int i = 0; i < 16 && lo < hi; i ++ ) {

			int mid = ( lo + hi ) >> 1;
			if ( envMarginalCdf( mid ) <= r.x ) lo = mid + 1; else hi = mid;

		}

		int y = lo;
		float c0 = envMarginalCdf( y - 1 ), c1 = envMarginalCdf( y );

		// column within that row
		lo = 0;
		hi = size.x - 1;
		for ( int i = 0; i < 16 && lo < hi; i ++ ) {

			int mid = ( lo + hi ) >> 1;
			if ( envConditionalCdf( mid, y ) <= r.y ) lo = mid + 1; else hi = mid;

		}

		int x = lo;
		float d0 = envConditionalCdf( x - 1, y ), d1 = envConditionalCdf( x, y );

		// reuse the remainder of each random number to place the sample inside the texel
		float dv = clamp( ( r.x - c0 ) / max( c1 - c0, 1e-30 ), 0.0, 0.9999 );
		float du = clamp( ( r.y - d0 ) / max( d1 - d0, 1e-30 ), 0.0, 0.9999 );
		vec2 uv = vec2( ( float( x ) + du ) / float( size.x ), ( float( y ) + dv ) / float( size.y ) );

		direction = equirectUvToDirection( uv );
		color = texture2D( envMapInfo.map, uv ).rgb;
		return ( c1 - c0 ) * ( d1 - d0 ) * float( size.x * size.y ) * equirectDirectionPdf( direction );

	}

	// Window portals (patch 7). In a closed room daylight only arrives through the windows, so with probability
	// PORTAL_PROB the sky is sampled towards a random point on a random window instead of from its CDF. Direct
	// samples and sky hits by BSDF rays both use the same mixture pdf, so the estimate stays unbiased.
	const float PORTAL_PROB = 0.75;

	// solid-angle pdf of reaching direction d from o through a uniformly sampled point of portal i (0: misses it)
	float portalPdf( int i, vec3 o, vec3 d ) {

		vec3 u = portalU[ i ], v = portalV[ i ];
		vec3 n = cross( u, v );
		float area = 4.0 * length( n );
		n = normalize( n );
		float dn = dot( d, n );
		if ( abs( dn ) < 1e-6 ) return 0.0;
		float t = dot( portalCenter[ i ] - o, n ) / dn;
		if ( t <= 0.0 ) return 0.0;
		vec3 q = o + d * t - portalCenter[ i ];
		if ( abs( dot( q, u ) ) > dot( u, u ) || abs( dot( q, v ) ) > dot( v, v ) ) return 0.0;
		return t * t / ( area * abs( dn ) );

	}

	float portalsPdf( vec3 o, vec3 d ) {

		float p = 0.0;
		for ( int i = 0; i < MAX_PORTALS; i ++ ) {

			if ( i >= portalCount ) break;
			p += portalPdf( i, o, d );

		}

		return p / float( max( portalCount, 1 ) );

	}

	// world-space pdf of the sky light strategy (CDF or portals) for direction d from o; color = sky radiance
	float envLightPdf( vec3 o, vec3 d, inout vec3 color ) {

		float pEnv = sampleEquirect( envRotation3x3 * d, color );
		if ( portalCount == 0 ) return pEnv;
		return ( 1.0 - PORTAL_PROB ) * pEnv + PORTAL_PROB * portalsPdf( o, d );

	}

	// world-space direction sample of the sky light strategy; returns its mixture pdf
	float sampleEnvLight( vec3 o, inout vec3 color, inout vec3 direction ) {

		if ( portalCount > 0 && rand( 17 ) < PORTAL_PROB ) {

			vec3 r = rand3( 18 );
			int i = min( int( r.x * float( portalCount ) ), portalCount - 1 );
			vec3 q = portalCenter[ i ] + ( 2.0 * r.y - 1.0 ) * portalU[ i ] + ( 2.0 * r.z - 1.0 ) * portalV[ i ];
			direction = normalize( q - o );

		} else {

			sampleEquirectProbability( rand2( 7 ), color, direction );
			direction = invEnvRotation3x3 * direction;

		}

		return envLightPdf( o, direction, color );

	}
`;

// Rebuilds the sky tables as exact 32-bit CDFs (PBRT's piecewise-constant 2D distribution, weighted by
// luminance × sin θ) after the library has preprocessed the map. Uses names the bundle already imports.
const ENV_TABLES_JS = `		this.totalSum = totalSumValue;
		this.map = map;

		// PROFIN VRAY: exact 32-bit CDF tables (replace the interpolated 16-bit inverse-CDF tables above)
		{
			const { width: W, height: H, data: px } = map.image;
			const read = px instanceof Uint16Array ? DataUtils.fromHalfFloat : ( v ) => v;
			const cond = new Float32Array( W * H ), marg = new Float32Array( H );
			let total = 0;
			for ( let y = 0; y < H; y ++ ) {

				const sinTheta = Math.sin( Math.PI * ( y + 0.5 ) / H );
				let row = 0;
				for ( let x = 0; x < W; x ++ ) {

					const i = 4 * ( y * W + x );
					row += Math.max( 0.2126 * read( px[ i ] ) + 0.7152 * read( px[ i + 1 ] ) + 0.0722 * read( px[ i + 2 ] ), 0 ) * sinTheta;
					cond[ y * W + x ] = row;

				}

				for ( let x = 0; x < W; x ++ ) cond[ y * W + x ] = row > 0 ? cond[ y * W + x ] / row : ( x + 1 ) / W;
				cond[ y * W + W - 1 ] = 1;
				total += row;
				marg[ y ] = total;

			}

			for ( let y = 0; y < H; y ++ ) marg[ y ] = total > 0 ? marg[ y ] / total : ( y + 1 ) / H;
			marg[ H - 1 ] = 1;
			const floatTex = ( data, w, h ) => {

				const t = new DataTexture( data, w, h, RedFormat, FloatType );
				t.minFilter = t.magFilter = NearestFilter;
				t.wrapS = t.wrapT = ClampToEdgeWrapping;
				t.generateMipmaps = false;
				t.needsUpdate = true;
				return t;

			};
			this.marginalWeights.dispose();
			this.conditionalWeights.dispose();
			this.marginalWeights = floatTex( marg, H, 1 );
			this.conditionalWeights = floatTex( cond, W, H );
		}

	}`;

const PATCHES = [
  {
    name: '1. shadow rays start on the viewer side',
    // hitPoint is pushed toward the sampled bounce; rough reflections often sample below the surface, so the
    // shadow ray started underneath, hit its own surface, and the light was lost (16–25% on matte/fabric)
    find: 'gl_FragColor.rgb += directLightContribution( - ray.direction, surf, state, hitPoint );',
    replace: `vec3 lightOrigin = stepRayOrigin( ray.origin, ray.direction, surf.faceNormal * sign( dot( surf.faceNormal, - ray.direction ) ), surfaceHit.dist );
						gl_FragColor.rgb += directLightContribution( - ray.direction, surf, state, lightOrigin );`,
  },
  {
    name: '2. sky sampling reads the exact CDF tables',
    find: /\t\/\/ samples the color given env map with CDF and returns the pdf of the direction[\s\S]*?(?=`;\n\nconst light_sampling_functions)/,
    replace: ENV_SAMPLING_GLSL,
  },
  {
    name: '3. exact Fresnel for dielectric reflections',
    // Schlick was ~10% below the exact Fresnel equations at typical angles (0.0403 vs 0.044; V-Ray: exact)
    find: 'vec3 F = evaluateFresnel( dot( wo, wh ), eta, f0Color, f90Color );',
    replace: `vec3 dielectricF = surf.specularColor * surf.specularIntensity * dielectricFresnel( abs( dot( wo, wh ) ), eta );
		vec3 F = mix( dielectricF, schlickFresnel( dot( wo, wh ), surf.color, vec3( 1.0 ) ), metalness );`,
  },
  {
    name: '4. exact Fresnel for the clear coat',
    find: 'float F = schlickFresnel( dot( wi, wh ), f0 );',
    replace: 'float F = dielectricFresnel( abs( dot( wi, wh ) ), eta );',
  },
  {
    name: '5. sky tables as exact 32-bit CDFs',
    find: '\t\tthis.totalSum = totalSumValue;\n\t\tthis.map = map;\n\n\t}',
    replace: ENV_TABLES_JS,
  },
  {
    name: '6a. bump shadowing (Chiang, Li & Burley 2019)',
    // a normal map tilts the shading normal but cannot shadow itself: bumpy fabric got brighter under
    // grazing light while V-Ray darkened it. Smoothed shadowing term G = min(1, cos(ng,wi) / (cos(ns,wi) cos(ng,ns))).
    find: 'void getLobeWeights(',
    replace: `float bumpShadowing( vec3 wi, SurfaceRecord surf ) {

		vec3 ng = normalize( surf.normalInvBasis * ( surf.faceNormal * sign( dot( surf.faceNormal, surf.normal ) ) ) );
		if ( ng.z >= 0.99999 || wi.z <= 0.0 ) return 1.0;
		float G = min( 1.0, max( dot( ng, wi ), 0.0 ) / ( wi.z * ng.z ) );
		return ( - G * G + G + 1.0 ) * G;

	}

	void getLobeWeights(`,
  },
  {
    name: '7a. window portal uniforms (shader)',
    find: 'uniform float environmentIntensity;',
    replace: `uniform float environmentIntensity;

				// PROFIN VRAY window portals: rectangles given by centre and half-axes (world space)
				#define MAX_PORTALS 8
				uniform int portalCount;
				uniform vec3 portalCenter[ MAX_PORTALS ];
				uniform vec3 portalU[ MAX_PORTALS ];
				uniform vec3 portalV[ MAX_PORTALS ];`,
  },
  {
    name: '7b. window portal uniforms (material)',
    find: 'environmentIntensity: { value: 1.0 },',
    replace: `environmentIntensity: { value: 1.0 },
				portalCount: { value: 0 },
				portalCenter: { value: Array.from( { length: 8 }, () => new Vector3() ) },
				portalU: { value: Array.from( { length: 8 }, () => new Vector3() ) },
				portalV: { value: Array.from( { length: 8 }, () => new Vector3() ) },`,
  },
  {
    name: '7c. direct sky light samples through portals',
    find: /float envPdf = sampleEquirectProbability\( rand2\( 7 \), envColor, envDirection \);\s*envDirection = invEnvRotation3x3 \* envDirection;/,
    replace: 'float envPdf = sampleEnvLight( rayOrigin, envColor, envDirection );',
  },
  {
    name: '7d. sky hits by BSDF rays use the same mixture pdf',
    find: 'float envPdf = sampleEquirect( envRotation3x3 * ray.direction, envColor );',
    replace: 'float envPdf = envLightPdf( ray.origin, ray.direction, envColor );',
  },
  {
    name: '6b. apply bump shadowing to the base lobes',
    find: '\t\t// transmission\n\t\tif ( transmissionWeight > 0.0 && wi.z < 0.0 ) {',
    replace: '\t\tcolor *= bumpShadowing( wi, surf );\n\n\t\t// transmission\n\t\tif ( transmissionWeight > 0.0 && wi.z < 0.0 ) {',
  },
];

async function source(file) {
  if (file) return fs.readFileSync(file, 'utf8');
  const res = await fetch(`${CDN}/build/index.module.js`);
  if (!res.ok) throw new Error(`download failed: ${res.status}`);
  return res.text();
}

async function license(file) {
  const local = file && path.join(path.dirname(file), '..', 'LICENSE');
  if (local && fs.existsSync(local)) return fs.readFileSync(local, 'utf8');
  const res = await fetch(`${CDN}/LICENSE`);
  if (!res.ok) throw new Error(`licence download failed: ${res.status}`);
  return res.text();
}

const fromArg = process.argv.indexOf('--from');
const from = fromArg > 0 ? process.argv[fromArg + 1] : null;
let code = await source(from);
for (const p of PATCHES) {
  const hits = typeof p.find === 'string' ? code.split(p.find).length - 1 : (code.match(new RegExp(p.find.source, 'g')) || []).length;
  if (hits !== 1) throw new Error(`patch "${p.name}" matched ${hits} times (expected 1); the library changed, update the patch`);
  code = code.replace(p.find, () => p.replace);
  console.log(`applied ${p.name}`);
}

const header = `// PROFIN VRAY engine: three-gpu-pathtracer ${VERSION} (MIT, see LICENSE) with V-Ray-matched fixes.
// Generated by build.mjs; edit the patches there, not this file.
`;
fs.writeFileSync(path.join(here, 'pathtracer.module.js'), header + code);
fs.writeFileSync(path.join(here, 'LICENSE'), await license(from));
console.log(`wrote ${path.relative(process.cwd(), path.join(here, 'pathtracer.module.js'))}`);
