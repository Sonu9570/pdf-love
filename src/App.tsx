import { useEffect, useRef, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './lib/supabase'
import { AuthModal, type AuthMode } from './components/AuthModal'
import { PDFDocument, StandardFonts, degrees, rgb, type PDFImage } from 'pdf-lib'
import * as pdfjsLib from 'pdfjs-dist'
import type ExcelJS from 'exceljs'
import {
  Archive,
  ArrowRight,
  ChevronDown,
  Combine,
  Download,
  FileImage,
  FileText,
  Image,
  Menu,
  RotateCw,
  Scissors,
  Table,
  Upload,
  X,
  Zap,
} from 'lucide-react'
import './App.css'

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString()

type ToolId = 'merge' | 'image' | 'compress' | 'split' | 'rotate' | 'pdfjpg' | 'excelEdit' | 'excelPdf'
type PdfPageSize = 'a4' | 'letter' | 'a3' | 'original'
type ImageFormat = 'jpeg' | 'png'
type TargetSizeUnit = 'KB' | 'MB'

const pageSizes: Record<Exclude<PdfPageSize, 'original'>, [number, number]> = {
  a4: [595.28, 841.89],
  letter: [612, 792],
  a3: [841.89, 1190.55],
}

const tools = [
  { id: 'merge' as ToolId, title: 'Merge PDF', desc: 'Combine PDFs in the order you want', icon: Combine, color: '#f04438', soft: '#fff1f0' },
  { id: 'image' as ToolId, title: 'JPG to PDF', desc: 'Convert JPG or PNG images to PDF', icon: Image, color: '#f79009', soft: '#fff7e6' },
  { id: 'compress' as ToolId, title: 'Compress PDF', desc: 'Reduce file size while keeping quality', icon: Archive, color: '#12b76a', soft: '#ecfdf3' },
  { id: 'split' as ToolId, title: 'Split PDF', desc: 'Extract selected pages from a PDF', icon: Scissors, color: '#7f56d9', soft: '#f4f3ff' },
  { id: 'rotate' as ToolId, title: 'Rotate PDF', desc: 'Rotate PDF pages easily', icon: RotateCw, color: '#2e90fa', soft: '#eff8ff' },
  { id: 'pdfjpg' as ToolId, title: 'PDF to JPG', desc: 'Convert PDF pages into JPG images', icon: FileImage, color: '#e5489a', soft: '#fdf2fa' },
  { id: 'excelEdit' as ToolId, title: 'Edit Excel', desc: 'Edit spreadsheet cells and download as Excel', icon: Table, color: '#12b76a', soft: '#ecfdf3' },
  { id: 'excelPdf' as ToolId, title: 'Excel to PDF', desc: 'Convert Excel sheets into a paginated PDF', icon: FileText, color: '#2e90fa', soft: '#eff8ff' },
]

function downloadBytes(bytes: Uint8Array, name: string, type = 'application/pdf') {
  const copy = new Uint8Array(bytes)
  const blob = new Blob([copy.buffer], { type })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function getTargetBytes(value: string, unit: TargetSizeUnit) {
  if (!value.trim()) return null
  const amount = Number(value)
  if (!Number.isFinite(amount) || amount <= 0) throw new Error('Enter a target size greater than zero.')
  return Math.floor(amount * (unit === 'MB' ? 1024 * 1024 : 1024))
}

function formatFileSize(bytes: number) {
  return bytes >= 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toFixed(2)} MB`
    : `${(bytes / 1024).toFixed(0)} KB`
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality?: number) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('Could not export this page as an image.')), type, quality)
  })
}

function drawImagePage(document: PDFDocument, image: PDFImage, sourceWidth: number, sourceHeight: number, pageSize: PdfPageSize) {
  const dimensions: [number, number] = pageSize === 'original' ? [sourceWidth, sourceHeight] : pageSizes[pageSize]
  const page = document.addPage(dimensions)
  const scale = Math.min(page.getWidth() / sourceWidth, page.getHeight() / sourceHeight)
  const width = sourceWidth * scale
  const height = sourceHeight * scale
  page.drawImage(image, {
    x: (page.getWidth() - width) / 2,
    y: (page.getHeight() - height) / 2,
    width,
    height,
  })
}

async function createImagePdf(files: File[], pageSize: PdfPageSize, targetBytes: number | null) {
  const fileBytes = await Promise.all(files.map((file) => file.arrayBuffer()))
  const originalDocument = await PDFDocument.create()
  for (let index = 0; index < files.length; index++) {
    const file = files[index]
    const bytes = fileBytes[index]
    const image = file.type === 'image/png' ? await originalDocument.embedPng(bytes) : await originalDocument.embedJpg(bytes)
    drawImagePage(originalDocument, image, image.width, image.height, pageSize)
  }
  let best = await originalDocument.save()
  if (!targetBytes || best.length <= targetBytes) return best

  const bitmaps = await Promise.all(files.map((file) => createImageBitmap(file)))
  const presets = [
    { scale: 1, quality: 0.9 },
    { scale: 0.82, quality: 0.78 },
    { scale: 0.68, quality: 0.66 },
    { scale: 0.54, quality: 0.55 },
    { scale: 0.42, quality: 0.45 },
    { scale: 0.3, quality: 0.35 },
    { scale: 0.22, quality: 0.25 },
  ]
  try {
    for (const preset of presets) {
      const output = await PDFDocument.create()
      for (const bitmap of bitmaps) {
        const canvas = globalThis.document.createElement('canvas')
        canvas.width = Math.max(1, Math.round(bitmap.width * preset.scale))
        canvas.height = Math.max(1, Math.round(bitmap.height * preset.scale))
        const context = canvas.getContext('2d')
        if (!context) throw new Error('Could not create an image canvas in this browser.')
        context.fillStyle = '#fff'
        context.fillRect(0, 0, canvas.width, canvas.height)
        context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
        const blob = await canvasToBlob(canvas, 'image/jpeg', preset.quality)
        const image = await output.embedJpg(await blob.arrayBuffer())
        drawImagePage(output, image, bitmap.width, bitmap.height, pageSize)
      }
      const bytes = await output.save()
      if (bytes.length < best.length) best = bytes
      if (bytes.length <= targetBytes) return bytes
    }
  } finally {
    bitmaps.forEach((bitmap) => bitmap.close())
  }
  return best
}

async function rasterizePdfToTarget(data: Uint8Array, targetBytes: number) {
  const loadingTask = pdfjsLib.getDocument({ data })
  const pdf = await loadingTask.promise
  const presets = [
    { scale: 1.25, quality: 0.86 },
    { scale: 1, quality: 0.76 },
    { scale: 0.78, quality: 0.66 },
    { scale: 0.58, quality: 0.54 },
    { scale: 0.42, quality: 0.42 },
  ]
  let best: Uint8Array | null = null
  try {
    for (const preset of presets) {
      const output = await PDFDocument.create()
      for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
        const sourcePage = await pdf.getPage(pageNumber)
        const baseViewport = sourcePage.getViewport({ scale: 1 })
        const viewport = sourcePage.getViewport({ scale: preset.scale })
        const canvas = document.createElement('canvas')
        canvas.width = Math.ceil(viewport.width)
        canvas.height = Math.ceil(viewport.height)
        const context = canvas.getContext('2d')
        if (!context) throw new Error('Could not create an image canvas in this browser.')
        await sourcePage.render({ canvasContext: context, canvas, viewport }).promise
        const blob = await canvasToBlob(canvas, 'image/jpeg', preset.quality)
        const image = await output.embedJpg(await blob.arrayBuffer())
        const page = output.addPage([baseViewport.width, baseViewport.height])
        page.drawImage(image, { x: 0, y: 0, width: baseViewport.width, height: baseViewport.height })
      }
      const bytes = await output.save({ useObjectStreams: true })
      if (!best || bytes.length < best.length) best = bytes
      if (bytes.length <= targetBytes) return { bytes, reachedTarget: true }
    }
  } finally {
    await loadingTask.destroy()
  }
  if (!best) throw new Error('This PDF does not contain any pages.')
  return { bytes: best, reachedTarget: false }
}

function getWorksheetRows(worksheet: ExcelJS.Worksheet) {
  return Array.from({ length: worksheet.rowCount }, (_, rowIndex) =>
    Array.from({ length: worksheet.columnCount }, (_, columnIndex) =>
      worksheet.getCell(rowIndex + 1, columnIndex + 1).text,
    ),
  )
}

function getColumnLabel(columnIndex: number) {
  let column = columnIndex + 1
  let label = ''
  while (column > 0) {
    const remainder = (column - 1) % 26
    label = String.fromCharCode(65 + remainder) + label
    column = Math.floor((column - 1) / 26)
  }
  return label
}

function parseEditedCellValue(value: string, previous: ExcelJS.CellValue): ExcelJS.CellValue {
  if (value === '') return null
  if (typeof previous === 'number' && Number.isFinite(Number(value))) return Number(value)
  if (typeof previous === 'boolean') return value.toLowerCase() === 'true'
  return value
}

function fitPdfText(value: string, font: Awaited<ReturnType<PDFDocument['embedFont']>>, width: number, fontSize: number) {
  let text = value.replace(/\r?\n/g, ' ')
  try {
    font.encodeText(text)
  } catch {
    text = text.replace(/[^\x20-\x7E]/g, '?')
  }
  while (text && font.widthOfTextAtSize(text, fontSize) > width) {
    text = text.slice(0, -1)
  }
  return text
}

async function createWorkbookPdf(workbook: ExcelJS.Workbook, pageSize: Exclude<PdfPageSize, 'original'>) {
  const document = await PDFDocument.create()
  const regular = await document.embedFont(StandardFonts.Helvetica)
  const bold = await document.embedFont(StandardFonts.HelveticaBold)
  const [paperWidth, paperHeight] = pageSizes[pageSize]
  const size: [number, number] = paperWidth > paperHeight ? [paperWidth, paperHeight] : [paperHeight, paperWidth]
  const margin = 32
  const contentWidth = size[0] - margin * 2
  const rowHeight = 18
  const rowsPerPage = Math.max(1, Math.floor((size[1] - margin * 2 - 36) / rowHeight) - 1)
  const columnsPerPage = Math.max(1, Math.floor(contentWidth / 80))

  for (const worksheet of workbook.worksheets) {
    const rowCount = Math.max(worksheet.rowCount, 1)
    const columnCount = Math.max(worksheet.columnCount, 1)
    for (let columnStart = 1; columnStart <= columnCount; columnStart += columnsPerPage) {
      const visibleColumns = Math.min(columnsPerPage, columnCount - columnStart + 1)
      const columnWidth = contentWidth / visibleColumns
      for (let rowStart = 1; rowStart <= rowCount; rowStart += rowsPerPage) {
        const page = document.addPage(size)
        const title = columnCount > columnsPerPage
          ? `${worksheet.name} - columns ${columnStart}-${columnStart + visibleColumns - 1}`
          : worksheet.name
        page.drawText(fitPdfText(title, bold, contentWidth, 14), {
          x: margin,
          y: size[1] - margin - 14,
          size: 14,
          font: bold,
          color: rgb(0.13, 0.16, 0.22),
        })

        for (let rowOffset = 0; rowOffset < rowsPerPage && rowStart + rowOffset <= rowCount; rowOffset++) {
          const rowNumber = rowStart + rowOffset
          const top = size[1] - margin - 28 - rowOffset * rowHeight
          const y = top - rowHeight
          if (rowNumber === 1) {
            page.drawRectangle({ x: margin, y, width: contentWidth, height: rowHeight, color: rgb(0.94, 0.95, 0.97) })
          }
          page.drawLine({ start: { x: margin, y }, end: { x: size[0] - margin, y }, thickness: 0.35, color: rgb(0.85, 0.87, 0.9) })
          for (let columnOffset = 0; columnOffset < visibleColumns; columnOffset++) {
            const columnNumber = columnStart + columnOffset
            const cellText = worksheet.getCell(rowNumber, columnNumber).text
            const text = fitPdfText(cellText, rowNumber === 1 ? bold : regular, columnWidth - 8, 8)
            page.drawText(text, {
              x: margin + columnOffset * columnWidth + 4,
              y: y + 5,
              size: 8,
              font: rowNumber === 1 ? bold : regular,
              color: rgb(0.2, 0.23, 0.29),
            })
          }
        }
      }
    }
  }

  return document.save()
}

function App() {
  const [activeTool, setActiveTool] = useState<ToolId | null>(null)
  const [session, setSession] = useState<Session | null>(null)
  const [authOpen, setAuthOpen] = useState(false)
  const [authMode, setAuthMode] = useState<AuthMode>('login')

  useEffect(() => {
    if (!supabase) return
    let mounted = true
    supabase.auth.getSession().then(({ data, error }) => {
      if (mounted && !error) setSession(data.session)
    })
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, nextSession) => {
      setSession(nextSession)
      if (event === 'PASSWORD_RECOVERY') {
        setAuthMode('update')
        setAuthOpen(true)
      }
    })
    return () => {
      mounted = false
      subscription.unsubscribe()
    }
  }, [])
  const [files, setFiles] = useState<File[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [pdfPageSize, setPdfPageSize] = useState<PdfPageSize>('a4')
  const [imageScale, setImageScale] = useState('1.5')
  const [imageFormat, setImageFormat] = useState<ImageFormat>('jpeg')
  const [targetSize, setTargetSize] = useState('')
  const [targetSizeUnit, setTargetSizeUnit] = useState<TargetSizeUnit>('KB')
  const [notice, setNotice] = useState('')
  const [workbook, setWorkbook] = useState<ExcelJS.Workbook | null>(null)
  const [activeSheet, setActiveSheet] = useState('')
  const [spreadsheetRows, setSpreadsheetRows] = useState<string[][]>([])
  const inputRef = useRef<HTMLInputElement>(null)

  const tool = tools.find((item) => item.id === activeTool)
  const isExcelTool = activeTool === 'excelEdit' || activeTool === 'excelPdf'

  const accept = activeTool === 'merge' || activeTool === 'compress' || activeTool === 'split' || activeTool === 'rotate'
    ? '.pdf,application/pdf'
    : activeTool === 'image' ? '.jpg,.jpeg,.png,image/jpeg,image/png'
      : isExcelTool ? '.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        : '.pdf,application/pdf'

  const openTool = (id: ToolId) => {
    setActiveTool(id)
    setFiles([])
    setError('')
    setPdfPageSize('a4')
    setImageScale('1.5')
    setImageFormat('jpeg')
    setTargetSize('')
    setTargetSizeUnit('KB')
    setNotice('')
    setWorkbook(null)
    setActiveSheet('')
    setSpreadsheetRows([])
  }

  const addFiles = (incoming: FileList | null) => {
    if (!incoming) return
    setError('')
    const selected = Array.from(incoming)
    const multiple = activeTool === 'merge' || activeTool === 'image'
    setFiles((old) => multiple ? [...old, ...selected] : selected.slice(0, 1))
    setWorkbook(null)
    setActiveSheet('')
    setSpreadsheetRows([])
  }

  const removeFile = (index: number) => {
    setFiles((old) => old.filter((_, i) => i !== index))
    setWorkbook(null)
    setActiveSheet('')
    setSpreadsheetRows([])
  }

  const changeSheet = (name: string) => {
    const worksheet = workbook?.getWorksheet(name)
    if (!worksheet) return
    setActiveSheet(name)
    setSpreadsheetRows(getWorksheetRows(worksheet))
  }

  const editCell = (rowIndex: number, columnIndex: number, value: string) => {
    const worksheet = workbook?.getWorksheet(activeSheet)
    if (worksheet) {
      const cell = worksheet.getCell(rowIndex + 1, columnIndex + 1)
      cell.value = parseEditedCellValue(value, cell.value)
    }
    setSpreadsheetRows((rows) => rows.map((row, currentRow) => currentRow === rowIndex
      ? row.map((cell, currentColumn) => currentColumn === columnIndex ? value : cell)
      : row,
    ))
  }

  const process = async () => {
    if (!activeTool || !files.length) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const maxOutputBytes = activeTool === 'image' || activeTool === 'compress' || activeTool === 'pdfjpg' || activeTool === 'excelPdf'
        ? getTargetBytes(targetSize, targetSizeUnit)
        : null

      if (activeTool === 'merge') {
        const out = await PDFDocument.create()
        for (const file of files) {
          const source = await PDFDocument.load(await file.arrayBuffer())
          const pages = await out.copyPages(source, source.getPageIndices())
          pages.forEach((page) => out.addPage(page))
        }
        downloadBytes(await out.save({ useObjectStreams: true }), 'merged.pdf')
      }

      if (activeTool === 'image') {
        const bytes = await createImagePdf(files, pdfPageSize, maxOutputBytes)
        if (maxOutputBytes && bytes.length > maxOutputBytes) {
          setNotice(`Could not reach ${targetSize} ${targetSizeUnit}; the closest result is ${formatFileSize(bytes.length)}.`)
        }
        downloadBytes(bytes, 'images.pdf')
      }

      if (activeTool === 'compress') {
        const sourceBytes = new Uint8Array(await files[0].arrayBuffer())
        const source = await PDFDocument.load(sourceBytes, { ignoreEncryption: true })
        source.setTitle('Compressed PDF')
        const out = await PDFDocument.create()
        const pages = await out.copyPages(source, source.getPageIndices())
        pages.forEach((page) => out.addPage(page))
        out.setProducer('PDFilo')
        let bytes = await out.save({ useObjectStreams: true, addDefaultPage: false })
        if (maxOutputBytes && bytes.length > maxOutputBytes) {
          const rasterized = await rasterizePdfToTarget(sourceBytes, maxOutputBytes)
          bytes = rasterized.bytes
          setNotice(rasterized.reachedTarget
            ? 'Pages were flattened into images to meet the target; text will no longer be selectable.'
            : `Could not reach ${targetSize} ${targetSizeUnit}; the closest result is ${formatFileSize(bytes.length)}. Pages were flattened into images.`)
        }
        downloadBytes(bytes, 'compressed.pdf')
      }

      if (activeTool === 'split') {
        const source = await PDFDocument.load(await files[0].arrayBuffer())
        const rangeInput = (document.querySelector('#page-range') as HTMLInputElement)?.value || '1'
        const indices = new Set<number>()
        for (const part of rangeInput.split(',')) {
          if (part.includes('-')) {
            const [start, end] = part.split('-').map(Number)
            for (let i = Math.max(1, start); i <= Math.min(source.getPageCount(), end); i++) indices.add(i - 1)
          } else if (Number(part) >= 1) indices.add(Number(part) - 1)
        }
        const out = await PDFDocument.create()
        const valid = [...indices].filter((i) => i >= 0 && i < source.getPageCount())
        if (!valid.length) throw new Error('Please enter a valid page range.')
        const pages = await out.copyPages(source, valid)
        pages.forEach((page) => out.addPage(page))
        downloadBytes(await out.save(), 'split.pdf')
      }

      if (activeTool === 'rotate') {
        const source = await PDFDocument.load(await files[0].arrayBuffer())
        const angle = Number((document.querySelector('#rotate-angle') as HTMLSelectElement)?.value || 90)
        source.getPages().forEach((page) => page.setRotation(degrees(page.getRotation().angle + angle)))
        downloadBytes(await source.save(), 'rotated.pdf')
      }

      if (activeTool === 'pdfjpg') {
        const data = new Uint8Array(await files[0].arrayBuffer())
        const loadingTask = pdfjsLib.getDocument({ data })
        const pdf = await loadingTask.promise
        let oversizedPages = 0
        let largestPageSize = 0
        try {
          for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
            const page = await pdf.getPage(pageNumber)
            const mimeType = imageFormat === 'png' ? 'image/png' : 'image/jpeg'
            const presets = maxOutputBytes
              ? [
                  { scale: 1, quality: 0.92 },
                  { scale: 0.85, quality: 0.8 },
                  { scale: 0.7, quality: 0.68 },
                  { scale: 0.55, quality: 0.55 },
                  { scale: 0.4, quality: 0.42 },
                  { scale: 0.3, quality: 0.3 },
                ]
              : [{ scale: 1, quality: 0.92 }]
            let blob: Blob | null = null
            for (const preset of presets) {
              const viewport = page.getViewport({ scale: Number(imageScale) * preset.scale })
              const canvas = document.createElement('canvas')
              canvas.width = Math.ceil(viewport.width)
              canvas.height = Math.ceil(viewport.height)
              const context = canvas.getContext('2d')
              if (!context) throw new Error('Could not create an image canvas in this browser.')
              await page.render({ canvasContext: context, canvas, viewport }).promise
              blob = await canvasToBlob(canvas, mimeType, preset.quality)
              if (!maxOutputBytes || blob.size <= maxOutputBytes) break
            }
            if (!blob) throw new Error('Could not export this page as an image.')
            if (maxOutputBytes && blob.size > maxOutputBytes) {
              oversizedPages++
              largestPageSize = Math.max(largestPageSize, blob.size)
            }
            const url = URL.createObjectURL(blob)
            const link = document.createElement('a')
            link.href = url
            link.download = `page-${pageNumber}.${imageFormat}`
            link.click()
            setTimeout(() => URL.revokeObjectURL(url), 1000)
          }
        } finally {
          await loadingTask.destroy()
        }
        if (oversizedPages) {
          setNotice(`${oversizedPages} page(s) exceeded the target; largest image is ${formatFileSize(largestPageSize)}.`)
        }
      }

      if (activeTool === 'excelEdit') {
        if (!workbook) {
          const { default: ExcelJSModule } = await import('exceljs')
          const loadedWorkbook = new ExcelJSModule.Workbook()
          await loadedWorkbook.xlsx.load(await files[0].arrayBuffer())
          const firstSheet = loadedWorkbook.worksheets[0]
          if (!firstSheet) throw new Error('This Excel file does not contain any worksheets.')
          setWorkbook(loadedWorkbook)
          setActiveSheet(firstSheet.name)
          setSpreadsheetRows(getWorksheetRows(firstSheet))
        } else {
          const bytes = await workbook.xlsx.writeBuffer()
          downloadBytes(new Uint8Array(bytes), 'edited-workbook.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
        }
      }

      if (activeTool === 'excelPdf') {
        const { default: ExcelJSModule } = await import('exceljs')
        const loadedWorkbook = new ExcelJSModule.Workbook()
        await loadedWorkbook.xlsx.load(await files[0].arrayBuffer())
        let pdf = await createWorkbookPdf(loadedWorkbook, pdfPageSize === 'original' ? 'a4' : pdfPageSize)
        if (maxOutputBytes && pdf.length > maxOutputBytes) {
          const rasterized = await rasterizePdfToTarget(pdf, maxOutputBytes)
          pdf = rasterized.bytes
          setNotice(rasterized.reachedTarget
            ? 'Pages were flattened into images to meet the target; text will no longer be selectable.'
            : `Could not reach ${targetSize} ${targetSizeUnit}; the closest result is ${formatFileSize(pdf.length)}. Pages were flattened into images.`)
        }
        downloadBytes(pdf, 'workbook.pdf')
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Something went wrong. Please try another file.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="app">
      <header className="nav">
        <button className="brand" onClick={() => setActiveTool(null)} aria-label="PDFilo home">
          <span className="brand-mark"><FileText size={21} strokeWidth={2.6} /></span>
          <span>PDFilo</span>
        </button>
        <nav className="nav-links">
          <button>All PDF Tools <ChevronDown size={15} /></button>
          <button>Convert PDF <ChevronDown size={15} /></button>
          <button>Compress PDF</button>
        </nav>
        <div className="nav-actions">
          {session?.user ? (
            <>
              <span className="user-email" title={session.user.email ?? 'Signed in'}>{session.user.email}</span>
              <button className="login" onClick={() => { void supabase?.auth.signOut() }}>Log out</button>
            </>
          ) : (
            <>
              <button className="login" onClick={() => { setAuthMode('login'); setAuthOpen(true) }}>Log in</button>
              <button className="signup" onClick={() => { setAuthMode('signup'); setAuthOpen(true) }}>Sign up</button>
            </>
          )}
          <button className="menu"><Menu size={22} /></button>
        </div>
      </header>

      <main>
        <section className="hero-section">
          <div className="hero-badge"><Zap size={14} fill="currentColor" /> Simple. Fast. Private.</div>
          <h1>Every PDF tool you need,<br /><span>in one place</span></h1>
          <p>Convert, merge, compress and edit PDFs directly in your browser.</p>
        </section>

        <section className="tools-grid" aria-label="PDF tools">
          {tools.map((item) => {
            const Icon = item.icon
            return (
              <button className="tool-card" key={item.id} onClick={() => openTool(item.id)}>
                <span className="tool-icon" style={{ color: item.color, background: item.soft }}><Icon size={29} /></span>
                <span className="tool-copy">
                  <strong>{item.title}</strong>
                  <small>{item.desc}</small>
                </span>
                <ArrowRight className="tool-arrow" size={19} />
              </button>
            )
          })}
        </section>

        <section className="trust">
          <div><strong>100%</strong><span>Browser-based</span></div>
          <div><strong>Free</strong><span>No hidden costs</span></div>
          <div><strong>Secure</strong><span>Files stay private</span></div>
        </section>
      </main>

      {authOpen && (
        <AuthModal
          mode={authMode}
          onModeChange={setAuthMode}
          onClose={() => setAuthOpen(false)}
        />
      )}

      {activeTool && tool && (
        <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && setActiveTool(null)}>
          <div className={`tool-modal${activeTool === 'excelEdit' && workbook ? ' spreadsheet-modal' : ''}`}>
            <button className="close" onClick={() => setActiveTool(null)} aria-label="Close"><X size={20} /></button>
            <div className="modal-icon" style={{ color: tool.color, background: tool.soft }}><tool.icon size={32} /></div>
            <h2>{tool.title}</h2>
            <p>{tool.desc}</p>

            {files.length === 0 ? (
              <div className="dropzone" onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); addFiles(event.dataTransfer.files) }}>
                <button className="upload-button" onClick={() => inputRef.current?.click()}>
                  <Upload size={20} /> Select {activeTool === 'image' ? 'images' : isExcelTool ? 'Excel file (.xlsx)' : 'PDF files'}
                </button>
                <span>or drop files here</span>
              </div>
            ) : (
              <div className="file-list">
                {files.map((file, index) => (
                  <div className="file-row" key={`${file.name}-${index}`}>
                    <span className="file-icon"><FileText size={18} /></span>
                    <div><strong>{file.name}</strong><small>{(file.size / 1024 / 1024).toFixed(2)} MB</small></div>
                    <button onClick={() => removeFile(index)} aria-label="Remove file"><X size={17} /></button>
                  </div>
                ))}
                <button className="add-more" onClick={() => inputRef.current?.click()}>+ Add more files</button>
              </div>
            )}

            <input ref={inputRef} className="hidden-input" type="file" accept={accept} multiple={activeTool === 'merge' || activeTool === 'image'} onChange={(event) => { addFiles(event.target.files); event.target.value = '' }} />

            {activeTool === 'split' && files.length > 0 && (
              <label className="option-row">Pages <input id="page-range" defaultValue="1" placeholder="e.g. 1-3, 5" /></label>
            )}
            {activeTool === 'rotate' && files.length > 0 && (
              <label className="option-row">Angle <select id="rotate-angle"><option value="90">90° clockwise</option><option value="180">180°</option><option value="270">90° counterclockwise</option></select></label>
            )}

            {activeTool === 'image' && (
              <label className="option-row">PDF page size
                <select value={pdfPageSize} onChange={(event) => setPdfPageSize(event.target.value as PdfPageSize)}>
                  <option value="a4">A4</option><option value="letter">Letter</option><option value="original">Original image size</option>
                </select>
              </label>
            )}
            {(activeTool === 'image' || activeTool === 'compress' || activeTool === 'pdfjpg' || activeTool === 'excelPdf') && (
              <label className="option-row">Target max size
                <input className="size-number" type="number" min="0.01" step="any" placeholder="Optional" value={targetSize} onChange={(event) => setTargetSize(event.target.value)} />
                <select aria-label="Target size unit" value={targetSizeUnit} onChange={(event) => setTargetSizeUnit(event.target.value as TargetSizeUnit)}>
                  <option value="KB">KB</option><option value="MB">MB</option>
                </select>
              </label>
            )}
            {targetSize && activeTool === 'image' && <p className="option-note">Images may be resized and JPEG-compressed to approach the PDF size target.</p>}
            {targetSize && (activeTool === 'compress' || activeTool === 'excelPdf') && <p className="option-note">If needed, pages are rasterized to reach the target, so text may no longer be selectable.</p>}
            {targetSize && activeTool === 'pdfjpg' && <p className="option-note">The size target applies to each exported page image.</p>}
            {activeTool === 'pdfjpg' && (
              <>
                <label className="option-row">Image resolution
                  <select value={imageScale} onChange={(event) => setImageScale(event.target.value)}>
                    <option value="1">Standard (1x)</option><option value="1.5">Large (1.5x)</option><option value="2">High (2x)</option><option value="3">Print (3x)</option>
                  </select>
                </label>
                <label className="option-row">Image format
                  <select value={imageFormat} onChange={(event) => setImageFormat(event.target.value as ImageFormat)}>
                    <option value="jpeg">JPG</option><option value="png">PNG</option>
                  </select>
                </label>
              </>
            )}
            {activeTool === 'excelPdf' && (
              <label className="option-row">PDF page size
                <select value={pdfPageSize === 'original' ? 'a4' : pdfPageSize} onChange={(event) => setPdfPageSize(event.target.value as PdfPageSize)}>
                  <option value="a4">A4 landscape</option><option value="letter">Letter landscape</option><option value="a3">A3 landscape</option>
                </select>
              </label>
            )}
            {activeTool === 'excelEdit' && workbook && (
              <>
                <label className="option-row">Worksheet
                  <select value={activeSheet} onChange={(event) => changeSheet(event.target.value)}>
                    {workbook.worksheets.map((worksheet) => <option key={worksheet.id} value={worksheet.name}>{worksheet.name}</option>)}
                  </select>
                </label>
                {spreadsheetRows.length > 0 ? (
                  <div className="spreadsheet-preview">
                    <table className="spreadsheet-grid">
                      <thead><tr><th></th>{spreadsheetRows[0]?.map((_, index) => <th key={index}>{getColumnLabel(index)}</th>)}</tr></thead>
                      <tbody>
                        {spreadsheetRows.map((row, rowIndex) => (
                          <tr key={rowIndex}>
                            <th>{rowIndex + 1}</th>
                            {row.map((cell, columnIndex) => (
                              <td key={columnIndex}>
                                <input aria-label={`Row ${rowIndex + 1}, column ${columnIndex + 1}`} value={cell} onChange={(event) => editCell(rowIndex, columnIndex, event.target.value)} />
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : <p className="empty-sheet">This worksheet has no cells yet.</p>}
              </>
            )}

            {error && <div className="error">{error}</div>}
            {notice && <div className="notice">{notice}</div>}
            {files.length > 0 && <button className="process-button" disabled={busy} onClick={process}>{busy ? 'Processing...' : activeTool === 'excelEdit' && workbook ? 'Download edited workbook' : activeTool === 'excelEdit' ? 'Open spreadsheet' : tool.title} <Download size={18} /></button>}
          </div>
        </div>
      )}
    </div>
  )
}

export default App
