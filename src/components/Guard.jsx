import { Component } from 'react'
import { SECONDARY } from './ui'

/** Si algo de dentro falla, se avisa aquí y el resto de la pantalla sigue funcionando. */
export default class Guard extends Component {
  state = { failed: false }

  static getDerivedStateFromError() { return { failed: true } }

  componentDidCatch(error) { console.error('Pantalla:', error) }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div role="alert" className="p-4 text-center text-sm">
        <p className="mb-3">Esta parte ha fallado. Tu trabajo está guardado.</p>
        <button type="button" onClick={() => this.setState({ failed: false })} className={SECONDARY}>Reintentar</button>
      </div>
    )
  }
}
