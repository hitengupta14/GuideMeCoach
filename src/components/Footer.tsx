import Image from 'next/image'
import Link from 'next/link'

export function Footer() {
  return (
    <footer className="bg-surface text-muted py-12 mt-16 border-t border-line">
      <div className="container mx-auto px-4">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          <div>
            <div className="flex items-center gap-3 mb-4">
              <Image
                src="/brand/guidemecoach-mark.svg"
                alt=""
                width={28}
                height={28}
                className="h-7 w-7"
              />
              <p className="text-fg font-bold text-lg">GuideMeCoach</p>
            </div>
            <p className="text-sm leading-relaxed">
              Structured Exercise Knowledge Platform with step-by-step instructions 
              and personalized training guidance for Indian fitness enthusiasts.
            </p>
          </div>
          
          <div>
            <h2 className="text-fg font-semibold mb-4">Quick Links</h2>
            <ul className="space-y-2 text-sm">
              <li><Link href="/exercises" className="hover:text-fg transition">Exercise Library</Link></li>
              <li><Link href="/body-map" className="hover:text-fg transition">Body Map</Link></li>
              <li><Link href="/pricing" className="hover:text-fg transition">Pricing</Link></li>
              <li><Link href="/terms" className="hover:text-fg transition">Terms</Link></li>
              <li><Link href="/privacy" className="hover:text-fg transition">Privacy</Link></li>
              <li><Link href="/medical-disclaimer" className="hover:text-fg transition">Medical Disclaimer</Link></li>
            </ul>
          </div>
          
          <div>
            <h2 className="text-fg font-semibold mb-4">About</h2>
            <p className="text-sm leading-relaxed">
              An exercise library with step-by-step instructions, a weekly planner and a workout log.
              General fitness guidance, not medical advice.
            </p>
          </div>
        </div>
        
        <div className="border-t border-line mt-8 pt-8 text-center text-sm">
          <p>&copy; {new Date().getFullYear()} GuideMeCoach. All rights reserved.</p>
        </div>
      </div>
    </footer>
  )
}
