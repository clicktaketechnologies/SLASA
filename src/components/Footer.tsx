import React from 'react';
import { Link } from 'react-router-dom';
import { Facebook, Twitter, Instagram, Linkedin, Phone, Mail, MapPin } from 'lucide-react';
import SlasaLogo from './SlasaLogo';
import { useSiteSettings } from '../hooks/useSiteSettings';

const Footer = () => {
  const settings = useSiteSettings();

  const socials = [
    { key: 'facebook', url: settings.socials.facebook, Icon: Facebook, label: 'Facebook' },
    { key: 'twitter', url: settings.socials.twitter, Icon: Twitter, label: 'Twitter' },
    { key: 'instagram', url: settings.socials.instagram, Icon: Instagram, label: 'Instagram' },
    { key: 'linkedin', url: settings.socials.linkedin, Icon: Linkedin, label: 'LinkedIn' },
  ].filter((s) => s.url);

  return (
    <footer className="bg-neutral-900 text-white pt-20 pb-10">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-12 mb-16">
          {/* Company Info */}
          <div className="space-y-6">
            <Link to="/" className="flex items-center space-x-3" aria-label="Slasa Tuition Centre — Est. 2007">
              <SlasaLogo className="h-16 w-auto" />
              <span className="flex flex-col leading-none">
                <span className="font-heading font-black text-2xl tracking-tight text-white">Slasa</span>
                <span className="font-bold text-[11px] tracking-[0.3em] uppercase text-secondary mt-1.5">Est. 2007</span>
              </span>
            </Link>
            <p className="text-white/80 leading-relaxed">
              Providing expert tuition and academic support for students in Nottingham since 2007. Empowering the next
              generation through quality education and modern teaching methods.
            </p>
            {socials.length > 0 && (
              <div className="flex space-x-4">
                {socials.map(({ key, url, Icon, label }) => (
                  <a
                    key={key}
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Slasa Academy on ${label}`}
                    className="bg-white/10 p-3 rounded-full hover:bg-primary transition-all duration-300 shadow-lg"
                  >
                    <Icon size={20} />
                  </a>
                ))}
              </div>
            )}
          </div>

          {/* Quick Links */}
          <div>
            <h3 className="font-heading font-bold text-lg mb-8 relative inline-block">
              Quick Links
              <span className="absolute -bottom-2 left-0 w-8 h-1 bg-secondary rounded-full"></span>
            </h3>
            <ul className="space-y-4">
              <li><Link to="/book-assessment" className="text-white/80 hover:text-white hover:translate-x-1 inline-block transition-all font-bold">Book Free Assessment</Link></li>
              <li><Link to="/courses" className="text-white/80 hover:text-white hover:translate-x-1 inline-block transition-all">Our Courses</Link></li>
              <li><Link to="/certifications" className="text-white/80 hover:text-white hover:translate-x-1 inline-block transition-all">Certifications</Link></li>
              <li><Link to="/tuition" className="text-white/80 hover:text-white hover:translate-x-1 inline-block transition-all">Tuition Methodology</Link></li>
              <li><Link to="/retakes" className="text-white/80 hover:text-white hover:translate-x-1 inline-block transition-all">GCSE Retakes</Link></li>
              <li><Link to="/faq" className="text-white/80 hover:text-white hover:translate-x-1 inline-block transition-all">FAQs</Link></li>
              <li><Link to="/registration" className="text-white/80 hover:text-white hover:translate-x-1 inline-block transition-all">Enrollment</Link></li>
              <li><Link to="/login" className="text-white/80 hover:text-white hover:translate-x-1 inline-block transition-all">Parent / Student Portal</Link></li>
            </ul>
          </div>

          {/* Courses */}
          <div>
            <h3 className="font-heading font-bold text-lg mb-8 relative inline-block">
              Popular Courses
              <span className="absolute -bottom-2 left-0 w-8 h-1 bg-primary-light rounded-full"></span>
            </h3>
            <ul className="space-y-4">
              <li><Link to="/courses/ks2" className="text-white/80 hover:text-white hover:translate-x-1 inline-block transition-all">KS2 SATs Prep</Link></li>
              <li><Link to="/courses/sats" className="text-white/80 hover:text-white hover:translate-x-1 inline-block transition-all">SATs Tuition</Link></li>
              <li><Link to="/courses/gcse" className="text-white/80 hover:text-white hover:translate-x-1 inline-block transition-all">GCSE Coaching</Link></li>
              <li><Link to="/courses/alevel" className="text-white/80 hover:text-white hover:translate-x-1 inline-block transition-all">A Level Tuition</Link></li>
              <li><Link to="/courses/11plus" className="text-white/80 hover:text-white hover:translate-x-1 inline-block transition-all">11+ Entrance Exam</Link></li>
              <li><Link to="/courses/urdu" className="text-white/80 hover:text-white hover:translate-x-1 inline-block transition-all">Urdu Language</Link></li>
            </ul>
          </div>

          {/* Contact Info */}
          <div>
            <h3 className="font-heading font-bold text-lg mb-8 relative inline-block">
              Contact Us
              <span className="absolute -bottom-2 left-0 w-8 h-1 bg-secondary rounded-full"></span>
            </h3>
            <ul className="space-y-5">
              <li className="flex items-start space-x-4">
                <div className="bg-white/10 p-2 rounded-lg text-secondary">
                  <MapPin size={20} />
                </div>
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(settings.address)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-white/80 text-sm leading-relaxed pt-1 hover:text-white"
                >
                  {settings.address}
                </a>
              </li>
              <li className="flex items-start space-x-4">
                <div className="bg-white/10 p-2 rounded-lg text-secondary">
                  <Phone size={20} />
                </div>
                <div className="flex flex-col space-y-1 pt-1">
                  <a href={`https://wa.me/${settings.whatsapp}`} target="_blank" rel="noopener noreferrer" className="text-white/80 text-sm hover:text-white">WhatsApp</a>
                  <a href={`tel:${settings.phone.replace(/\s/g, '')}`} className="text-white/80 text-sm hover:text-white">{settings.phone}</a>
                  <a href={`tel:${settings.mobile.replace(/\s/g, '')}`} className="text-white/80 text-sm hover:text-white">{settings.mobile}</a>
                </div>
              </li>
              <li className="flex items-start space-x-4">
                <div className="bg-white/10 p-2 rounded-lg text-secondary">
                  <Mail size={20} />
                </div>
                <a href={`mailto:${settings.supportEmail}`} className="text-white/80 text-sm pt-1 hover:text-white">{settings.supportEmail}</a>
              </li>
            </ul>
          </div>
        </div>

        <div className="border-t border-white/10 pt-10 flex flex-col md:flex-row justify-between items-center gap-6">
          <div className="text-white/60 text-sm text-center md:text-left">
            <p>© {new Date().getFullYear()} Slasa Academy. All rights reserved.</p>
            <p className="mt-2">
              Powered by <a href="https://www.clicktaketech.com" target="_blank" rel="noopener noreferrer" className="text-secondary hover:text-white transition-colors font-medium">ClickTake Technologies</a>
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-6 text-sm text-white/60">
            <Link to="/privacy" className="hover:text-white transition-colors">Privacy Policy</Link>
            <Link to="/terms" className="hover:text-white transition-colors">Terms of Service</Link>
            <Link to="/cookies" className="hover:text-white transition-colors">Cookie Policy</Link>
          </div>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
