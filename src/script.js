import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import * as dat from 'lil-gui'
import * as CANNON from 'cannon-es' // install with: npm install cannon-es

/**
 * Debug
 */
const gui = new dat.GUI()
const debugObject = {}

/**
 * Base
 */
// Canvas
const canvas = document.querySelector('canvas.webgl')

// Scene
const scene = new THREE.Scene()

/**
 * Textures / Environment map
 */
const textureLoader = new THREE.TextureLoader()
const cubeTextureLoader = new THREE.CubeTextureLoader()

const environmentMapTexture = cubeTextureLoader.load([
    '/textures/environmentMaps/0/px.png',
    '/textures/environmentMaps/0/nx.png',
    '/textures/environmentMaps/0/py.png',
    '/textures/environmentMaps/0/ny.png',
    '/textures/environmentMaps/0/pz.png',
    '/textures/environmentMaps/0/nz.png'
])

scene.environment = environmentMapTexture

/**
 * Physics (cannon-es)
 */
const world = new CANNON.World()
world.gravity.set(0, -9.82, 0)
world.broadphase = new CANNON.SAPBroadphase(world)
world.allowSleep = true

// Default material + contact material
const defaultMaterial = new CANNON.Material('default')
const defaultContactMaterial = new CANNON.ContactMaterial(
  defaultMaterial,
  defaultMaterial,
  {
    friction: 0.1,
    restitution: 0.7
  }
)
world.addContactMaterial(defaultContactMaterial)
world.defaultContactMaterial = defaultContactMaterial

/**
 * Hit sound
 */
const hitSound = new Audio('/sounds/hit.mp3')
const playHitSound = (collision) => {
  const impactStrength = collision.contact.getImpactVelocityAlongNormal()
  if (impactStrength > 1.5) {
    hitSound.volume = Math.min(1, Math.random() * 1)
    hitSound.currentTime = 0
    hitSound.play().catch(() => {
      // Some browsers block autoplay before interaction; ignore errors
    })
  }
}

/**
 * Common Three.js materials / geometries (for performance)
 */
const sphereGeometry = new THREE.SphereGeometry(1, 32, 32) // will scale by radius
const boxGeometry = new THREE.BoxGeometry(1, 1, 1) // will scale for size
const sharedMaterial = new THREE.MeshStandardMaterial({
  metalness: 0.3,
  roughness: 0.4,
  envMap: environmentMapTexture,
  envMapIntensity: 0.5
})

/**
 * Floor (Three.js) & Floor (Cannon)
 */
const floor = new THREE.Mesh(
  new THREE.PlaneGeometry(10, 10),
  new THREE.MeshStandardMaterial({
    color: '#777777',
    metalness: 0.3,
    roughness: 0.4,
    envMap: environmentMapTexture,
    envMapIntensity: 0.5
  })
)
floor.receiveShadow = true
floor.rotation.x = - Math.PI * 0.5
floor.position.y = - 0.5
scene.add(floor)

// Cannon floor
const floorShape = new CANNON.Plane()
const floorBody = new CANNON.Body({
  mass: 0,
  shape: floorShape,
  material: defaultMaterial
})
// rotate plane so it faces up (same as Three.js rotation)
floorBody.quaternion.setFromAxisAngle(new CANNON.Vec3(-1, 0, 0), Math.PI * 0.5)
floorBody.position.set(0, -0.5, 0)
world.addBody(floorBody)

/**
 * Lights
 */
const ambientLight = new THREE.AmbientLight(0xffffff, 0.7)
scene.add(ambientLight)

const directionalLight = new THREE.DirectionalLight(0xffffff, 0.2)
directionalLight.castShadow = true
directionalLight.shadow.mapSize.set(1024, 1024)
directionalLight.shadow.camera.far = 15
directionalLight.shadow.camera.left = - 7
directionalLight.shadow.camera.top = 7
directionalLight.shadow.camera.right = 7
directionalLight.shadow.camera.bottom = - 7
directionalLight.position.set(5, 5, 5)
scene.add(directionalLight)

/**
 * Sizes
 */
const sizes = {
  width: window.innerWidth,
  height: window.innerHeight
}

window.addEventListener('resize', () =>
{
  // Update sizes
  sizes.width = window.innerWidth
  sizes.height = window.innerHeight

  // Update camera
  camera.aspect = sizes.width / sizes.height
  camera.updateProjectionMatrix()

  // Update renderer
  renderer.setSize(sizes.width, sizes.height)
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
})

/**
 * Camera
 */
// Base camera
const camera = new THREE.PerspectiveCamera(75, sizes.width / sizes.height, 0.1, 100)
camera.position.set(- 3, 3, 3)
scene.add(camera)

// Controls
const controls = new OrbitControls(camera, canvas)
controls.enableDamping = true

/**
 * Renderer
 */
const renderer = new THREE.WebGLRenderer({
  canvas: canvas
})
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
renderer.setSize(sizes.width, sizes.height)
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))

/**
 * Manage physics objects (pairs of mesh + body)
 */
const objectsToUpdate = []

/**
 * Utilities: createSphere, createBox
 */
const createSphere = (radius = 0.5, position = { x:0, y:3, z:0 }, mass = 1) => {
  // Three.js mesh
  const mesh = new THREE.Mesh(sphereGeometry, sharedMaterial)
  mesh.castShadow = true
  mesh.scale.set(radius, radius, radius)
  mesh.position.set(position.x, position.y, position.z)
  scene.add(mesh)

  // Cannon body
  const shape = new CANNON.Sphere(radius)
  const body = new CANNON.Body({
    mass: mass,
    position: new CANNON.Vec3(position.x, position.y, position.z),
    shape: shape,
    material: defaultMaterial
  })
  body.addEventListener('collide', playHitSound)
  world.addBody(body)

  // Save pair
  objectsToUpdate.push({ mesh, body })
}

const createBox = (width = 1, height = 1, depth = 1, position = { x:0, y:3, z:0 }, mass = 1) => {
  // Three.js mesh
  const mesh = new THREE.Mesh(boxGeometry, sharedMaterial)
  mesh.castShadow = true
  mesh.scale.set(width, height, depth)
  mesh.position.set(position.x, position.y, position.z)
  scene.add(mesh)

  // Cannon body: Box expects half-extents
  const halfExtents = new CANNON.Vec3(width * 0.5, height * 0.5, depth * 0.5)
  const shape = new CANNON.Box(halfExtents)
  const body = new CANNON.Body({
    mass: mass,
    position: new CANNON.Vec3(position.x, position.y, position.z),
    shape: shape,
    material: defaultMaterial
  })
  body.addEventListener('collide', playHitSound)
  world.addBody(body)

  // Save pair
  objectsToUpdate.push({ mesh, body })
}

/**
 * GUI: create random sphere / box, reset
 */
debugObject.createSphere = () => {
  createSphere(
    Math.random() * 0.5 + 0.1,
    {
      x: (Math.random() - 0.5) * 3,
      y: 3 + Math.random() * 2,
      z: (Math.random() - 0.5) * 3
    },
    Math.random() * 2 + 0.1
  )
}
gui.add(debugObject, 'createSphere').name('Create Sphere')

debugObject.createBox = () => {
  createBox(
    Math.random() * 1 + 0.2,
    Math.random() * 1 + 0.2,
    Math.random() * 1 + 0.2,
    {
      x: (Math.random() - 0.5) * 3,
      y: 3 + Math.random() * 2,
      z: (Math.random() - 0.5) * 3
    },
    Math.random() * 2 + 0.1
  )
}
gui.add(debugObject, 'createBox').name('Create Box')

debugObject.reset = () => {
  for (const object of objectsToUpdate) {
    object.body.removeEventListener('collide', playHitSound)
    world.removeBody(object.body)
    scene.remove(object.mesh)
  }
  objectsToUpdate.splice(0, objectsToUpdate.length)
}
gui.add(debugObject, 'reset').name('Reset')

/**
 * Optionally, create an initial sphere/box to match your original starter
 */
createSphere(0.5, { x: 0, y: 3, z: 0 })

/**
 * Animate / tick
 */
const clock = new THREE.Clock()
let oldElapsedTime = 0

const tick = () =>
{
  const elapsedTime = clock.getElapsedTime()
  const deltaTime = elapsedTime - oldElapsedTime
  oldElapsedTime = elapsedTime

  // Update physics
  // Use a fixed step of 1/60, give deltaTime and 3 iterations
  world.step(1 / 60, deltaTime, 3)

  // Sync Three.js meshes with Cannon bodies
  for (const object of objectsToUpdate) {
    object.mesh.position.copy(object.body.position)
    object.mesh.quaternion.copy(object.body.quaternion)
  }

  // Update controls
  controls.update()

  // Render
  renderer.render(scene, camera)

  // Call tick again on the next frame
  window.requestAnimationFrame(tick)
}

tick()
