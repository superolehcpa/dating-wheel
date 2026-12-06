declare module 'spin-wheel' {
  export interface WheelItem {
    label?: string
    labelColor?: string | null
    backgroundColor?: string | null
    image?: HTMLImageElement | null
    imageOpacity?: number
    imageRadius?: number
    imageRotation?: number
    imageScale?: number
    value?: unknown
    weight?: number
  }

  export interface WheelProps {
    borderColor?: string
    borderWidth?: number
    debug?: boolean
    image?: HTMLImageElement | null
    isInteractive?: boolean
    itemBackgroundColors?: string[]
    itemLabelAlign?: 'left' | 'center' | 'right'
    itemLabelBaselineOffset?: number
    itemLabelColors?: string[]
    itemLabelFont?: string
    itemLabelFontSizeMax?: number
    itemLabelRadius?: number
    itemLabelRadiusMax?: number
    itemLabelRotation?: number
    itemLabelStrokeColor?: string
    itemLabelStrokeWidth?: number
    items: WheelItem[]
    lineColor?: string
    lineWidth?: number
    pixelRatio?: number
    radius?: number
    rotation?: number
    rotationResistance?: number
    rotationSpeedMax?: number
    offset?: { x: number; y: number }
    onCurrentIndexChange?: ((event: { type: string; currentIndex: number }) => void) | null
    onRest?: ((event: { type: string; currentIndex: number; rotation: number }) => void) | null
    onSpin?: ((event: { type: string; method: string; rotationSpeed: number }) => void) | null
    overlayImage?: HTMLImageElement | null
    pointerAngle?: number
  }

  export class Wheel {
    constructor(container: Element, props?: Partial<WheelProps>)
    init(props?: Partial<WheelProps>): void
    remove(): void
    resize(): void
    spin(rotationSpeed?: number): void
    spinToItem(
      itemIndex?: number,
      duration?: number,
      spinToCenter?: boolean,
      numberOfRevolutions?: number,
      direction?: number,
      easingFunction?: ((t: number) => number) | null
    ): void
    stop(): void
    getCurrentIndex(): number
    items: WheelItem[]
    rotation: number
    isInteractive: boolean
    onCurrentIndexChange: WheelProps['onCurrentIndexChange']
    onRest: WheelProps['onRest']
    onSpin: WheelProps['onSpin']
  }
}
