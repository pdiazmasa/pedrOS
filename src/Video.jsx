import { useEffect } from 'react'
import { Route, Routes, useNavigate, useParams } from 'react-router-dom'
import Guard from './components/Guard'
import { disk } from './video/disk'
import Editor from './video/Editor'
import Projects from './video/Projects'
import { adoptProject } from './video/store'

/** Un editor nuevo por proyecto. */
function Fresh() {
  const { id } = useParams()
  return <Guard key={id}><Editor /></Guard>
}

export default function Video() {
  const navigate = useNavigate()
  // En el programa: proyectos abiertos con doble clic desde su carpeta.
  useEffect(() => {
    if (!disk) return undefined
    const open = async () => {
      const file = await disk.pending()
      if (!file) return
      try {
        navigate(`/video/${await adoptProject(file)}`)
      } catch (e) {
        console.error('Abrir proyecto:', e)
      }
    }
    open()
    return disk.onOpen(open)
  }, [navigate])

  return (
    <Routes>
      <Route index element={<Projects />} />
      <Route path=":id" element={<Fresh />} />
    </Routes>
  )
}
