import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Users, Loader2, GraduationCap, Award, BookOpen } from 'lucide-react';
import { Link } from 'react-router-dom';
import { collection, query, orderBy, onSnapshot } from 'firebase/firestore';
import { db } from '../firebase';

interface StaffMember {
  id: string;
  name: string;
  role: string;
  bio: string;
  image: string;
  order?: number;
}

const StaffGallery = () => {
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [loading, setLoading] = useState(true);

  const fallbackStaff = [
    { id: '1', name: 'Zahid Qureshi', role: 'Head of Academy', bio: 'Leads the academy and its teaching team, helping every child achieve their full potential.', image: '/images/staff/zahid-qureshi.jpg' },
    { id: '2', name: 'Atiq ur Rahman', role: 'English Tutor', bio: 'Builds students\u2019 reading, writing and exam confidence in every English lesson.', image: '/images/staff/atiq-ur-rahman.jpg' },
    { id: '3', name: 'Mahrukh Touqeer', role: 'Urdu Language and Maths Teacher', bio: 'Teaches our Urdu and Maths programmes with patience, energy and a love of language.', image: '/images/staff/mahrukh-touqeer.jpg' }
  ];

  // Round 5: ALL tutor teachers are always listed on this teacher page.
  // These specialist tutors are merged under whatever the CMS returns
  // (de-duplicated by name), so the complete teaching team shows here
  // even though the CMS only manages the core staff records.
  const specialistTutors: StaffMember[] = [
    { id: '4', name: 'Miss Noshaba Zulfiqar', role: 'GCSE Chemistry & Biology Tutor', bio: 'Specialist GCSE Chemistry and Biology tutor making science clear, accessible and exam-ready.', image: '/images/tutors/noshaba-zulfiqar.jpg' },
    { id: '5', name: 'Rafay Ahmed', role: 'GCSE Maths & Physics Tutor', bio: 'Supports GCSE students in Maths and Physics with focused, exam-driven teaching.', image: '/images/tutors/rafay-ahmed.jpg' },
    { id: '6', name: 'Alicia White', role: 'KS1 Tutor', bio: 'Nurtures our youngest learners, building strong KS1 foundations with patience and care.', image: '/images/tutors/alicia-white.jpg' },
    { id: '7', name: 'Chemistry & Biology Tutor', role: 'GCSE Specialist', bio: 'Focused GCSE Chemistry and Biology teaching with clear explanations and exam practice.', image: '/images/tutors/gcse-science-tutor.jpg' }
  ];

  useEffect(() => {
    const q = query(collection(db, 'staff'), orderBy('order', 'asc'));
    
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const items = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as StaffMember[];
      
      const cmsNames = new Set(items.map((s) => String(s.name || '').trim().toLowerCase()));
      const extras = specialistTutors.filter((t) => !cmsNames.has(t.name.toLowerCase()));
      setStaff(items.length > 0 ? [...items, ...extras] : [...fallbackStaff, ...specialistTutors]);
      setLoading(false);
    }, (error) => {
      // Graceful: fall back to the real staff profiles below if the data
      // API is unreachable — never leave the page stuck on the spinner.
      console.warn('Staff list unavailable, using built-in team:', (error as Error)?.message || error);
      setStaff([...fallbackStaff, ...specialistTutors]);
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  return (
    <div className="pt-24 pb-20">
      <section className="bg-gradient-to-br from-primary via-brand-orange to-secondary text-white py-20 mb-12 relative overflow-hidden">
        <div className="absolute inset-0 bg-[url('https://www.transparenttextures.com/patterns/cubes.png')] opacity-10"></div>
        <div className="absolute -top-24 -left-24 w-96 h-96 bg-brand-red rounded-full blur-[120px] opacity-20"></div>
        <div className="absolute bottom-0 right-0 w-[500px] h-[500px] bg-brand-yellow rounded-full blur-[150px] opacity-20"></div>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center relative z-10">
          <h1 className="text-4xl md:text-5xl font-bold mb-4">Meet Our Teachers & Staff</h1>
          <p className="text-white text-lg max-w-2xl mx-auto">
            The dedicated professionals behind our students' academic success.
          </p>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {loading ? (
          <div className="flex justify-center py-20">
            <Loader2 className="animate-spin text-primary" size={48} />
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-12">
            {staff.map((member, idx) => (
              <motion.div
                key={member.id || idx}
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: idx * 0.1 }}
                className="group bg-white rounded-[3rem] overflow-hidden shadow-sm border border-primary/10 hover:shadow-xl transition-all"
              >
                <div className="relative aspect-[4/5] overflow-hidden">
                  <img 
                    src={member.image} 
                    alt={member.name} 
                    className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-110"
                    referrerPolicy="no-referrer"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-primary/90 via-primary/20 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300 flex items-end p-8">
                    <p className="text-white text-sm italic leading-relaxed">"{member.bio}"</p>
                  </div>
                </div>
                <div className="p-8 text-center">
                  <h3 className="text-2xl font-bold mb-1">{member.name}</h3>
                  <p className="text-primary font-bold text-sm uppercase tracking-widest mb-4">{member.role}</p>
                  <div className="flex justify-center space-x-4 text-primary/20">
                    <GraduationCap size={20} />
                    <Award size={20} />
                    <BookOpen size={20} />
                  </div>
                </div>
              </motion.div>
            ))}
          </div>
        )}

        <div className="mt-24 bg-primary rounded-[4rem] p-12 md:p-20 text-center text-white relative overflow-hidden">
          <div className="absolute top-0 right-0 w-64 h-64 bg-white/10 rounded-full -mr-32 -mt-32 blur-3xl"></div>
          <div className="relative z-10">
            <h2 className="text-3xl md:text-4xl font-black mb-6">Want to Join Our Team?</h2>
            <p className="text-white text-xl mb-10 max-w-2xl mx-auto">
              We are always looking for passionate educators to join our growing academy in Nottingham.
            </p>
            <Link to="/careers" className="btn-secondary bg-white text-primary hover:bg-white/90 text-lg px-10 py-4">
              View Career Opportunities
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
};

export default StaffGallery;
